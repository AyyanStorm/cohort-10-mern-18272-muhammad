import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('note colours', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  it('persists, clears and validates allow-listed note colours', async function () {
    const owner = await createUserAndToken(app);
    const created = await request(app)
      .post('/api/notes')
      .set(authHeader(owner.token))
      .send({ title: 'Coloured', content: '<p>Body</p>', color: 'sky' });
    expect(created.status).to.equal(201);
    expect(created.body.data.note.color).to.equal('sky');

    const listed = await request(app).get('/api/notes').set(authHeader(owner.token));
    expect(listed.body.data.notes[0].color).to.equal('sky');

    const updated = await request(app)
      .put(`/api/notes/${created.body.data.note.id}`)
      .set(authHeader(owner.token))
      .send({ color: 'rose' });
    expect(updated.status).to.equal(200);
    expect(updated.body.data.note.color).to.equal('rose');

    const cleared = await request(app)
      .put(`/api/notes/${created.body.data.note.id}`)
      .set(authHeader(owner.token))
      .send({ color: null });
    expect(cleared.status).to.equal(200);
    expect(cleared.body.data.note.color).to.equal(null);

    const invalid = await request(app)
      .put(`/api/notes/${created.body.data.note.id}`)
      .set(authHeader(owner.token))
      .send({ color: 'neon-pink' });
    expect(invalid.status).to.equal(400);
    expect(invalid.body.error.code).to.equal('VALIDATION_ERROR');
  });

  it('enforces note ownership when changing a colour', async function () {
    const owner = await createUserAndToken(app);
    const intruder = await createUserAndToken(app);
    const created = await request(app)
      .post('/api/notes')
      .set(authHeader(owner.token))
      .send({ title: 'Mine', content: 'Body' });
    const forbidden = await request(app)
      .put(`/api/notes/${created.body.data.note.id}`)
      .set(authHeader(intruder.token))
      .send({ color: 'moss' });
    expect(forbidden.status).to.equal(403);
  });
});
