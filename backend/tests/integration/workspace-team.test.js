import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function wsHeaders(token, workspaceId) {
  return { ...authHeader(token), 'x-workspace-id': String(workspaceId) };
}

describe('Shared team workspaces (P5.3)', function () {
  this.timeout(40000);

  let owner;
  let member;
  let invitee;
  let workspace;
  let note;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app, { name: 'Owner' });
    member = await createUserAndToken(app, { name: 'Member' });
    invitee = await createUserAndToken(app, { name: 'Invitee' });
    const created = await request(app)
      .post('/api/workspaces')
      .set(authHeader(owner.token))
      .send({ name: 'Team Alpha', type: 'team' });
    expect(created.status).to.equal(201);
    workspace = created.body.data.workspace;
    const createdNote = await request(app)
      .post('/api/notes')
      .set(wsHeaders(owner.token, workspace.id))
      .send({ title: 'Team note', content: '<p>Shared with the team</p>' });
    expect(createdNote.status).to.equal(201);
    note = createdNote.body.data.note;
  });

  it('adds existing users as members with roles and enforces workspace ACLs', async function () {
    const denied = await request(app).get(`/api/workspaces/${workspace.id}/overview`).set(authHeader(member.token));
    expect(denied.status).to.equal(404);

    const added = await request(app)
      .post(`/api/workspaces/${workspace.id}/members`)
      .set(authHeader(owner.token))
      .send({ email: member.credentials.email, role: 'viewer' });
    expect(added.status).to.equal(201);
    expect(added.body.data.member.role).to.equal('viewer');
    const memberRowId = added.body.data.member.id;

    const overview = await request(app).get(`/api/workspaces/${workspace.id}/overview`).set(authHeader(member.token));
    expect(overview.status).to.equal(200);
    expect(overview.body.data.notes.map((n) => n.id)).to.include(note.id);
    expect(overview.body.data.members).to.have.length(2);

    const read = await request(app).get(`/api/notes/${note.id}`).set(authHeader(member.token));
    expect(read.status).to.equal(200);
    expect(read.body.data.note.sharedRole).to.equal('viewer');

    const writeDenied = await request(app).put(`/api/notes/${note.id}`).set(authHeader(member.token)).send({ title: 'Nope' });
    expect(writeDenied.status).to.equal(403);

    const memberCannotInvite = await request(app)
      .post(`/api/workspaces/${workspace.id}/members`)
      .set(authHeader(member.token))
      .send({ email: invitee.credentials.email, role: 'viewer' });
    expect(memberCannotInvite.status).to.equal(403);

    const promoted = await request(app)
      .patch(`/api/workspaces/${workspace.id}/members/${memberRowId}`)
      .set(authHeader(owner.token))
      .send({ role: 'editor' });
    expect(promoted.status).to.equal(200);
    expect(promoted.body.data.member.role).to.equal('editor');

    const edited = await request(app).put(`/api/notes/${note.id}`).set(authHeader(member.token)).send({ title: 'Team edited' });
    expect(edited.status).to.equal(200);

    const ownerRow = await db('workspace_members').where({ workspace_id: workspace.id, role: 'owner' }).first();
    const ownerRemove = await request(app)
      .delete(`/api/workspaces/${workspace.id}/members/${ownerRow.id}`)
      .set(authHeader(owner.token));
    expect(ownerRemove.status).to.equal(403);

    const removed = await request(app)
      .delete(`/api/workspaces/${workspace.id}/members/${memberRowId}`)
      .set(authHeader(owner.token));
    expect(removed.status).to.equal(200);
    const afterRemove = await request(app).get(`/api/notes/${note.id}`).set(authHeader(member.token));
    expect(afterRemove.status).to.be.oneOf([403, 404]);
  });

  it('invites users who do not have an account and converts them to members on acceptance', async function () {
    const email = `team-invite-${Date.now()}@example.com`;
    const invited = await request(app)
      .post(`/api/workspaces/${workspace.id}/members`)
      .set(authHeader(owner.token))
      .send({ email, role: 'editor' });
    expect(invited.status).to.equal(201);
    expect(invited.body.data.type).to.equal('invite');
    const { token, id: inviteId } = invited.body.data.invite;

    const list = await request(app).get(`/api/workspaces/${workspace.id}/members`).set(authHeader(owner.token));
    expect(list.body.data.invites).to.have.length(1);

    const wrong = await request(app).post('/api/sharing/invites/accept').set(authHeader(member.token)).send({ token });
    expect(wrong.status).to.equal(403);

    const newUser = await createUserAndToken(app, { email, name: 'New Teammate' });
    const accepted = await request(app).post('/api/sharing/invites/accept').set(authHeader(newUser.token)).send({ token });
    expect(accepted.status).to.equal(200);

    const members = await db('workspace_members').where({ workspace_id: workspace.id, user_id: newUser.user.id }).first();
    expect(members).to.be.ok;
    expect(members.role).to.equal('editor');
    const read = await request(app).get(`/api/notes/${note.id}`).set(authHeader(newUser.token));
    expect(read.status).to.equal(200);

    const revoke = await request(app)
      .delete(`/api/workspaces/${workspace.id}/invites/${inviteId}`)
      .set(authHeader(owner.token));
    expect(revoke.status).to.equal(200);
  });

  it('records team activity history and keeps it member-only', async function () {
    await request(app)
      .post(`/api/workspaces/${workspace.id}/members`)
      .set(authHeader(owner.token))
      .send({ email: member.credentials.email, role: 'viewer' });
    const activity = await request(app).get(`/api/workspaces/${workspace.id}/activity`).set(authHeader(member.token));
    expect(activity.status).to.equal(200);
    expect(activity.body.data.activities.some((a) => a.action === 'member.added')).to.equal(true);

    const outsider = await request(app).get(`/api/workspaces/${workspace.id}/activity`).set(authHeader(invitee.token));
    expect(outsider.status).to.equal(404);
  });
});
