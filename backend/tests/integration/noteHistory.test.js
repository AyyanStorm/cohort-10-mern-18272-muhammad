import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('note history and duplication', function () {
  this.timeout(25000);
  let owner;
  let stranger;

  before(async () => {
    await migrateLatest();
  });

  beforeEach(async () => {
    await truncateAll();
    owner = await createUserAndToken(app);
    stranger = await createUserAndToken(app, { email: 'other@example.com' });
  });

  async function createNote(token, body = {}) {
    const response = await request(app)
      .post('/api/notes')
      .set(authHeader(token))
      .send({ title: 'Original', content: '<p>Version one</p>', ...body });
    expect(response.status).to.equal(201);
    return response.body.data.note;
  }

  it('snapshots previous versions on edits and lists them newest first', async () => {
    const note = await createNote(owner.token);
    await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(owner.token))
      .send({ title: 'Second title', content: '<p>Version two</p>' })
      .expect(200);
    await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(owner.token))
      .send({ content: '<p>Version three</p>' })
      .expect(200);

    const list = await request(app)
      .get(`/api/notes/${note.id}/versions`)
      .set(authHeader(owner.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.versions).to.have.length(2);
    expect(list.body.data.versions[0]).to.include({
      title: 'Second title',
      content: '<p>Version two</p>',
    });
    expect(list.body.data.versions[1]).to.include({
      title: 'Original',
      content: '<p>Version one</p>',
    });
    expect(list.body.data.versions[0].createdAt).to.be.a('string');
  });

  it('does not snapshot state-only updates or identical saves', async () => {
    const note = await createNote(owner.token);
    await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(owner.token))
      .send({ pinned: true })
      .expect(200);
    await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(owner.token))
      .send({ title: 'Original', content: '<p>Version one</p>' })
      .expect(200);

    const list = await request(app)
      .get(`/api/notes/${note.id}/versions`)
      .set(authHeader(owner.token));
    expect(list.body.data.versions).to.have.length(0);
  });

  it('restores a version and keeps the overwritten state as a new snapshot', async () => {
    const note = await createNote(owner.token);
    await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(owner.token))
      .send({ title: 'Changed', content: '<p>Changed body</p>' })
      .expect(200);

    const versions = await request(app)
      .get(`/api/notes/${note.id}/versions`)
      .set(authHeader(owner.token));
    const oldest = versions.body.data.versions[0];

    const restored = await request(app)
      .post(`/api/notes/${note.id}/versions/${oldest.id}/restore`)
      .set(authHeader(owner.token));
    expect(restored.status).to.equal(200);
    expect(restored.body.data.note).to.include({
      title: 'Original',
      content: '<p>Version one</p>',
    });

    const after = await request(app)
      .get(`/api/notes/${note.id}/versions`)
      .set(authHeader(owner.token));
    expect(after.body.data.versions).to.have.length(2);
    expect(after.body.data.versions[0]).to.include({
      title: 'Changed',
      content: '<p>Changed body</p>',
    });
  });

  it('protects versions and duplicates across users and validates version ids', async () => {
    const note = await createNote(owner.token);
    await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(owner.token))
      .send({ content: '<p>Updated</p>' })
      .expect(200);
    const versions = await request(app)
      .get(`/api/notes/${note.id}/versions`)
      .set(authHeader(owner.token));
    const versionId = versions.body.data.versions[0].id;

    const strangerList = await request(app)
      .get(`/api/notes/${note.id}/versions`)
      .set(authHeader(stranger.token));
    expect(strangerList.status).to.equal(403);

    const strangerRestore = await request(app)
      .post(`/api/notes/${note.id}/versions/${versionId}/restore`)
      .set(authHeader(stranger.token));
    expect(strangerRestore.status).to.equal(403);

    const strangerDuplicate = await request(app)
      .post(`/api/notes/${note.id}/duplicate`)
      .set(authHeader(stranger.token));
    expect(strangerDuplicate.status).to.equal(403);

    const missingVersion = await request(app)
      .post(`/api/notes/${note.id}/versions/999999/restore`)
      .set(authHeader(owner.token));
    expect(missingVersion.status).to.equal(404);

    const badVersion = await request(app)
      .post(`/api/notes/${note.id}/versions/abc/restore`)
      .set(authHeader(owner.token));
    expect(badVersion.status).to.equal(400);
  });

  it('duplicates a note into a copy with the same content and folder', async () => {
    const note = await createNote(owner.token, {
      title: 'Launch plan',
      content: '<p>Steps</p>',
      folder: 'Work',
    });
    const duplicate = await request(app)
      .post(`/api/notes/${note.id}/duplicate`)
      .set(authHeader(owner.token));
    expect(duplicate.status).to.equal(201);
    expect(duplicate.body.data.note).to.include({
      title: 'Launch plan (copy)',
      content: '<p>Steps</p>',
      folder: 'Work',
    });
    expect(duplicate.body.data.note.id).not.to.equal(note.id);
  });
});
