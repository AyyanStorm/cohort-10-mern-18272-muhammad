import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function createNote(token, title, content) {
  const response = await request(app)
    .post('/api/notes')
    .set(authHeader(token))
    .send({ title, content });
  return response.body.data.note;
}

describe('note sorting and custom order', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  it('sorts by content size in both directions', async function () {
    const owner = await createUserAndToken(app);
    const small = await createNote(owner.token, 'Small', '<p>a</p>');
    const large = await createNote(owner.token, 'Large', `<p>${'x'.repeat(200)}</p>`);
    const medium = await createNote(owner.token, 'Medium', `<p>${'x'.repeat(50)}</p>`);

    const desc = await request(app)
      .get('/api/notes')
      .query({ sort: 'size_desc' })
      .set(authHeader(owner.token))
      .expect(200);
    expect(desc.body.data.notes.map((note) => note.id)).to.deep.equal([
      large.id,
      medium.id,
      small.id,
    ]);

    const asc = await request(app)
      .get('/api/notes')
      .query({ sort: 'size_asc' })
      .set(authHeader(owner.token))
      .expect(200);
    expect(asc.body.data.notes.map((note) => note.id)).to.deep.equal([
      small.id,
      medium.id,
      large.id,
    ]);
  });

  it('persists a custom order without bumping updated_at', async function () {
    const owner = await createUserAndToken(app);
    const stranger = await createUserAndToken(app);
    const a = await createNote(owner.token, 'A', '<p>a</p>');
    const b = await createNote(owner.token, 'B', '<p>b</p>');
    const c = await createNote(owner.token, 'C', '<p>c</p>');
    const before = await request(app)
      .get('/api/notes')
      .query({ sort: 'custom' })
      .set(authHeader(owner.token))
      .expect(200);
    const updatedAt = Object.fromEntries(
      before.body.data.notes.map((note) => [note.id, note.updated_at]),
    );

    await request(app)
      .post('/api/notes/reorder')
      .set(authHeader(owner.token))
      .send({ ids: [c.id, a.id, b.id] })
      .expect(200);

    const listed = await request(app)
      .get('/api/notes')
      .query({ sort: 'custom' })
      .set(authHeader(owner.token))
      .expect(200);
    expect(listed.body.data.notes.map((note) => note.id)).to.deep.equal([c.id, a.id, b.id]);
    expect(listed.body.data.notes.map((note) => note.sort_order)).to.deep.equal([0, 1, 2]);
    for (const note of listed.body.data.notes) {
      expect(note.updated_at).to.equal(updatedAt[note.id]);
    }

    await request(app)
      .post('/api/notes/reorder')
      .set(authHeader(stranger.token))
      .send({ ids: [a.id, b.id] })
      .expect(404);
  });
});
