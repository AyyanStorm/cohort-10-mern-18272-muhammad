import { expect } from 'chai';
import request from 'supertest';
import * as Y from 'yjs';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import collabService from '../../src/services/collabService.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function createNote(token, body = { title: 'Collab note', content: '<p>Hello team</p>' }) {
  const response = await request(app).post('/api/notes').set(authHeader(token)).send(body);
  expect(response.status).to.equal(201);
  return response.body.data.note;
}

describe('Realtime collaboration, comments and snapshots (P5.2)', function () {
  this.timeout(40000);

  let owner;
  let viewer;
  let note;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app, { name: 'Owner' });
    viewer = await createUserAndToken(app, { name: 'Viewer' });
    note = await createNote(owner.token);
  });

  async function grant(role) {
    const response = await request(app)
      .post('/api/sharing/collaborators')
      .set(authHeader(owner.token))
      .send({ resourceType: 'note', resourceId: note.id, email: viewer.credentials.email, role });
    expect(response.status).to.equal(201);
    return response.body.data.collaborator.id;
  }

  it('blocks comments and snapshots from users without access', async function () {
    const comments = await request(app).get(`/api/collab/notes/${note.id}/comments`).set(authHeader(viewer.token));
    expect(comments.status).to.be.oneOf([403, 404]);
    const snapshots = await request(app).post(`/api/collab/notes/${note.id}/snapshots`).set(authHeader(viewer.token)).send({ label: 'x' });
    expect(snapshots.status).to.be.oneOf([403, 404]);
  });

  it('supports threaded comments, mentions, realtime events and permissioned deletion', async function () {
    const grantId = await grant('viewer');
    const created = await request(app)
      .post(`/api/collab/notes/${note.id}/comments`)
      .set(authHeader(viewer.token))
      .send({ body: `Looks good @${owner.credentials.email}` });
    expect(created.status).to.equal(201);
    const commentId = created.body.data.comment.id;
    expect(created.body.data.comment.mentions).to.have.length(1);
    expect(created.body.data.comment.mentions[0].id).to.equal(owner.user.id);

    const reply = await request(app)
      .post(`/api/collab/notes/${note.id}/comments`)
      .set(authHeader(owner.token))
      .send({ body: 'Thanks!', parentId: commentId });
    expect(reply.status).to.equal(201);
    const replyId = reply.body.data.comment.id;

    const nested = await request(app)
      .post(`/api/collab/notes/${note.id}/comments`)
      .set(authHeader(owner.token))
      .send({ body: 'Nested', parentId: replyId });
    expect(nested.status).to.equal(400);
    expect(nested.body.error.code).to.equal('COMMENT_NESTING');

    const list = await request(app).get(`/api/collab/notes/${note.id}/comments`).set(authHeader(owner.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.comments).to.have.length(1);
    expect(list.body.data.comments[0].replies).to.have.length(1);
    expect(list.body.data.total).to.equal(2);

    const ownerDeletesViewer = await request(app)
      .delete(`/api/collab/notes/${note.id}/comments/${commentId}`)
      .set(authHeader(owner.token));
    expect(ownerDeletesViewer.status).to.equal(200);

    await request(app).delete(`/api/sharing/collaborators/${grantId}`).set(authHeader(owner.token));
    const denied = await request(app).get(`/api/collab/notes/${note.id}/comments`).set(authHeader(viewer.token));
    expect(denied.status).to.be.oneOf([403, 404]);
  });

  it('lets viewers read snapshots while editors create and restore them', async function () {
    const grantId = await grant('viewer');
    const snapshot = await request(app)
      .post(`/api/collab/notes/${note.id}/snapshots`)
      .set(authHeader(owner.token))
      .send({ label: 'First draft' });
    expect(snapshot.status).to.equal(201);
    const snapshotId = snapshot.body.data.snapshot.id;

    const viewerCreate = await request(app)
      .post(`/api/collab/notes/${note.id}/snapshots`)
      .set(authHeader(viewer.token))
      .send({ label: 'No' });
    expect(viewerCreate.status).to.equal(403);

    const viewerList = await request(app).get(`/api/collab/notes/${note.id}/snapshots`).set(authHeader(viewer.token));
    expect(viewerList.status).to.equal(200);
    expect(viewerList.body.data.snapshots).to.have.length(1);

    await db('notes').where({ id: note.id }).update({ title: 'Changed later', content: '<p>Changed</p>' });
    const restored = await request(app)
      .post(`/api/collab/notes/${note.id}/snapshots/${snapshotId}/restore`)
      .set(authHeader(owner.token));
    expect(restored.status).to.equal(200);
    expect(restored.body.data.restored.title).to.equal('Collab note');
    const row = await db('notes').where({ id: note.id }).first();
    expect(row.title).to.equal('Collab note');
    expect(row.content).to.include('Hello team');

    await db('resource_shares').where({ id: grantId }).update({ role: 'editor' });
    await db('notes').where({ id: note.id }).update({ title: 'Edited', content: '<p>Edited</p>' });
    const viewerRestore = await request(app)
      .post(`/api/collab/notes/${note.id}/snapshots/${snapshotId}/restore`)
      .set(authHeader(viewer.token));
    expect(viewerRestore.status).to.equal(200);
  });

  it('authorizes Yjs sync updates by share role and persists state', async function () {
    const editorId = await grant('viewer');
    const joinedOwner = await collabService.join(note.id, owner.user.id, 'socket-owner');
    expect(joinedOwner.role).to.equal('owner');
    const joinedViewer = await collabService.join(note.id, viewer.user.id, 'socket-viewer');
    expect(joinedViewer.role).to.equal('viewer');

    const remoteDoc = new Y.Doc();
    remoteDoc.getText('content').insert(0, 'viewer cannot write');
    const update = Buffer.from(Y.encodeStateAsUpdate(remoteDoc)).toString('base64');
    let denied = null;
    try {
      await collabService.applyUpdate(note.id, viewer.user.id, update);
    } catch (error) {
      denied = error;
    }
    expect(denied).to.not.equal(null);
    expect(denied.code).to.equal('SHARE_FORBIDDEN');

    await db('resource_shares').where({ id: editorId }).update({ role: 'editor' });
    await collabService.applyUpdate(note.id, viewer.user.id, update);
    await collabService.flushAll();
    const row = await db('collab_documents').where({ note_id: note.id }).first();
    expect(row).to.be.ok;
    expect(row.y_state).to.be.a('string').and.not.equal('');

    const restoredRoom = await collabService.join(note.id, owner.user.id, 'socket-owner-2');
    const checkDoc = new Y.Doc();
    Y.applyUpdate(checkDoc, new Uint8Array(Buffer.from(restoredRoom.state, 'base64')));
    expect(checkDoc.getText('content').toString()).to.equal('viewer cannot write');
  });
});
