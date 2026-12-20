import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function createNote(token, title) {
  const response = await request(app)
    .post('/api/notes')
    .set(authHeader(token))
    .send({ title, content: `<p>${title}</p>` });
  return response.body.data.note;
}

describe('recently viewed notes', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  it('lists notes in the order they were opened', async function () {
    const owner = await createUserAndToken(app);
    const first = await createNote(owner.token, 'First');
    const second = await createNote(owner.token, 'Second');

    await request(app).get(`/api/notes/${first.id}`).set(authHeader(owner.token)).expect(200);
    await request(app).get(`/api/notes/${second.id}`).set(authHeader(owner.token)).expect(200);

    const listed = await request(app)
      .get('/api/notes')
      .query({ view: 'viewed' })
      .set(authHeader(owner.token))
      .expect(200);

    expect(listed.body.data.notes.map((note) => note.id)).to.deep.equal([second.id, first.id]);
    expect(listed.body.data.total).to.equal(2);

    const counts = await request(app)
      .get('/api/notes/counts')
      .set(authHeader(owner.token))
      .expect(200);
    expect(counts.body.data.counts.viewed).to.equal(2);
  });

  it('does not record views from other users or views of trashed notes', async function () {
    const owner = await createUserAndToken(app);
    const stranger = await createUserAndToken(app);
    const note = await createNote(owner.token, 'Private');

    await request(app).get(`/api/notes/${note.id}`).set(authHeader(stranger.token)).expect(403);

    const strangerList = await request(app)
      .get('/api/notes')
      .query({ view: 'viewed' })
      .set(authHeader(stranger.token))
      .expect(200);
    expect(strangerList.body.data.notes).to.have.length(0);

    await request(app).get(`/api/notes/${note.id}`).set(authHeader(owner.token)).expect(200);
    await request(app).delete(`/api/notes/${note.id}`).set(authHeader(owner.token)).expect(204);

    const trashedList = await request(app)
      .get('/api/notes')
      .query({ view: 'viewed' })
      .set(authHeader(owner.token))
      .expect(200);
    expect(trashedList.body.data.notes).to.have.length(0);
  });
});
