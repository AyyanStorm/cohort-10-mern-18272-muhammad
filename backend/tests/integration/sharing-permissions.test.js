import crypto from 'node:crypto';

import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function createNote(token, body = { title: 'Shared note', content: '<p>Private body</p>' }) {
  const response = await request(app).post('/api/notes').set(authHeader(token)).send(body);
  expect(response.status).to.equal(201);
  return response.body.data.note;
}

describe('Sharing and permissions (P5.1)', function () {
  this.timeout(40000);

  let owner;
  let other;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app, { name: 'Owner' });
    other = await createUserAndToken(app, { name: 'Other' });
  });

  it('requires authentication and rejects non-owners', async function () {
    const note = await createNote(owner.token);
    const anonymous = await request(app).post('/api/sharing/links').send({ resourceType: 'note', resourceId: note.id });
    expect(anonymous.status).to.equal(401);

    const forbidden = await request(app)
      .post('/api/sharing/links')
      .set(authHeader(other.token))
      .send({ resourceType: 'note', resourceId: note.id });
    expect(forbidden.status).to.equal(404);
  });

  it('creates hashed public links, serves the note and revokes access', async function () {
    const note = await createNote(owner.token);
    const created = await request(app)
      .post('/api/sharing/links')
      .set(authHeader(owner.token))
      .send({ resourceType: 'note', resourceId: note.id, role: 'viewer' });
    expect(created.status).to.equal(201);
    const { token, url } = created.body.data.link;
    expect(url).to.include(`/s/${token}`);

    const row = await db('share_links').where({ id: created.body.data.link.id }).first();
    expect(row.token_hash).to.equal(crypto.createHash('sha256').update(token).digest('hex'));
    expect(row.token_hash).not.to.equal(token);

    const publicRead = await request(app).get(`/api/public/shares/${token}`);
    expect(publicRead.status).to.equal(200);
    expect(publicRead.body.data.note.title).to.equal('Shared note');
    expect(publicRead.body.data.note.content).to.include('Private body');

    const revoke = await request(app)
      .delete(`/api/sharing/links/${created.body.data.link.id}`)
      .set(authHeader(owner.token));
    expect(revoke.status).to.equal(200);

    const afterRevoke = await request(app).get(`/api/public/shares/${token}`);
    expect(afterRevoke.status).to.equal(404);
  });

  it('protects password links and enforces expiry', async function () {
    const note = await createNote(owner.token);
    const created = await request(app)
      .post('/api/sharing/links')
      .set(authHeader(owner.token))
      .send({ resourceType: 'note', resourceId: note.id, password: 'secret123' });
    const { token, id } = created.body.data.link;

    const locked = await request(app).get(`/api/public/shares/${token}`);
    expect(locked.status).to.equal(401);
    expect(locked.body.error.code).to.equal('SHARE_PASSWORD_REQUIRED');

    const wrong = await request(app).post(`/api/public/shares/${token}/unlock`).send({ password: 'wrong' });
    expect(wrong.status).to.equal(403);

    const good = await request(app).post(`/api/public/shares/${token}/unlock`).send({ password: 'secret123' });
    expect(good.status).to.equal(200);
    expect(good.body.data.note.title).to.equal('Shared note');

    await db('share_links').where({ id }).update({ expires_at: new Date(Date.now() - 1000) });
    const expired = await request(app).post(`/api/public/shares/${token}/unlock`).send({ password: 'secret123' });
    expect(expired.status).to.equal(410);
    expect(expired.body.error.code).to.equal('SHARE_LINK_EXPIRED');
  });

  it('grants viewer/editor roles to existing collaborators and enforces ACL', async function () {
    const note = await createNote(owner.token);
    const share = await request(app)
      .post('/api/sharing/collaborators')
      .set(authHeader(owner.token))
      .send({ resourceType: 'note', resourceId: note.id, email: other.credentials.email, role: 'viewer' });
    expect(share.status).to.equal(201);
    expect(share.body.data.type).to.equal('collaborator');
    const grantId = share.body.data.collaborator.id;

    const viewerGet = await request(app).get(`/api/notes/${note.id}`).set(authHeader(other.token));
    expect(viewerGet.status).to.equal(200);
    expect(viewerGet.body.data.note.sharedRole).to.equal('viewer');

    const viewerPut = await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(other.token))
      .send({ title: 'Hacked' });
    expect(viewerPut.status).to.equal(403);
    expect(viewerPut.body.error.code).to.equal('SHARE_VIEW_ONLY');

    await db('resource_shares').where({ id: grantId }).update({ role: 'editor' });
    const editorPut = await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(other.token))
      .send({ title: 'Edited together' });
    expect(editorPut.status).to.equal(200);
    expect(editorPut.body.data.note.sharedRole).to.equal('editor');

    const updated = await db('notes').where({ id: note.id }).first();
    expect(updated.title).to.equal('Edited together');

    await request(app).delete(`/api/sharing/collaborators/${grantId}`).set(authHeader(owner.token));
    const afterRevoke = await request(app).get(`/api/notes/${note.id}`).set(authHeader(other.token));
    expect(afterRevoke.status).to.equal(403);
  });

  it('lists shared items for collaborators and exports a shared copy', async function () {
    const note = await createNote(owner.token, { title: 'Export me', content: '<p>Export body</p>' });
    await request(app)
      .post('/api/sharing/collaborators')
      .set(authHeader(owner.token))
      .send({ resourceType: 'note', resourceId: note.id, email: other.credentials.email, role: 'viewer' });

    const shared = await request(app).get('/api/sharing/shared').set(authHeader(other.token));
    expect(shared.status).to.equal(200);
    expect(shared.body.data.items).to.have.length(1);
    expect(shared.body.data.items[0]).to.include({ resourceType: 'note', resourceId: note.id, role: 'viewer' });

    const exported = await request(app)
      .get('/api/sharing/export?resourceType=note&resourceId=' + note.id)
      .set(authHeader(other.token));
    expect(exported.status).to.equal(200);
    expect(exported.body.data.resource.content).to.include('Export body');

    const ownerExport = await request(app)
      .get('/api/sharing/export?resourceType=note&resourceId=' + note.id)
      .set(authHeader(owner.token));
    expect(ownerExport.status).to.equal(200);
  });

  it('creates an email invite for a new user and accepts it only with the matching account', async function () {
    const note = await createNote(owner.token);
    const invitedEmail = `invitee-${Date.now()}@example.com`;
    const invited = await request(app)
      .post('/api/sharing/collaborators')
      .set(authHeader(owner.token))
      .send({ resourceType: 'note', resourceId: note.id, email: invitedEmail, role: 'editor' });
    expect(invited.status).to.equal(201);
    expect(invited.body.data.type).to.equal('invite');
    const { token } = invited.body.data.invite;

    const wrongUser = await request(app)
      .post('/api/sharing/invites/accept')
      .set(authHeader(other.token))
      .send({ token });
    expect(wrongUser.status).to.equal(403);
    expect(wrongUser.body.error.code).to.equal('SHARE_INVITE_EMAIL_MISMATCH');

    const invitee = await createUserAndToken(app, { email: invitedEmail, name: 'Invitee' });
    const accepted = await request(app)
      .post('/api/sharing/invites/accept')
      .set(authHeader(invitee.token))
      .send({ token });
    expect(accepted.status).to.equal(200);
    expect(accepted.body.data).to.include({ resourceType: 'note', resourceId: note.id, role: 'editor' });

    const repeated = await request(app)
      .post('/api/sharing/invites/accept')
      .set(authHeader(invitee.token))
      .send({ token });
    expect(repeated.status).to.equal(404);

    const inviteeGet = await request(app).get(`/api/notes/${note.id}`).set(authHeader(invitee.token));
    expect(inviteeGet.status).to.equal(200);
    expect(inviteeGet.body.data.note.sharedRole).to.equal('editor');

    const pending = await request(app)
      .get(`/api/sharing/collaborators?resourceType=note&resourceId=${note.id}`)
      .set(authHeader(owner.token));
    expect(pending.status).to.equal(200);
    expect(pending.body.data.collaborators).to.have.length(1);
    expect(pending.body.data.invites).to.have.length(0);
  });

  it('shares folders publicly and reports owner-only sharing activity', async function () {
    const note = await createNote(owner.token, { title: 'Folder note', folder: 'Projects' });
    const folder = await db('folders').where({ user_id: owner.user.id }).first();
    const link = await request(app)
      .post('/api/sharing/links')
      .set(authHeader(owner.token))
      .send({ resourceType: 'folder', resourceId: folder.id });
    expect(link.status).to.equal(201);

    const publicFolder = await request(app).get(`/api/public/shares/${link.body.data.link.token}`);
    expect(publicFolder.status).to.equal(200);
    expect(publicFolder.body.data.resource.type).to.equal('folder');
    expect(publicFolder.body.data.resource.notes[0]).to.include({ title: 'Folder note' });

    const activity = await request(app)
      .get(`/api/sharing/activity?resourceType=note&resourceId=${note.id}`)
      .set(authHeader(owner.token));
    expect(activity.status).to.equal(200);

    const forbidden = await request(app)
      .get(`/api/sharing/activity?resourceType=folder&resourceId=${folder.id}`)
      .set(authHeader(other.token));
    expect(forbidden.status).to.equal(404);
  });
});
