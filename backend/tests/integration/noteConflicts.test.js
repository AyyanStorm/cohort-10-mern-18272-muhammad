import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('Note conflict detection', () => {
  let token;
  let note;

  before(async () => {
    await migrateLatest();
    await truncateAll();
    const session = await createUserAndToken(app, { email: 'conflict@example.com', name: 'Conflict User' });
    token = session.token;
    const created = await request(app)
      .post('/api/notes')
      .set(authHeader(token))
      .send({ title: 'Original', content: '<p>v1</p>' });
    note = created.body.data.note;
  });

  it('updates normally when expectedUpdatedAt matches the current note', async () => {
    const response = await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(token))
      .send({ content: '<p>v2</p>', expectedUpdatedAt: new Date(note.updated_at).toISOString() });
    expect(response.status).to.equal(200);
    expect(response.body.data.note.content).to.equal('<p>v2</p>');
    note = response.body.data.note;
  });

  it('rejects a stale expectedUpdatedAt with NOTE_CONFLICT and the current server note', async () => {
    const stale = new Date(Date.parse(note.updated_at) - 60000).toISOString();
    const response = await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(token))
      .send({ content: '<p>offline edit</p>', expectedUpdatedAt: stale });
    expect(response.status).to.equal(409);
    expect(response.body.error.code).to.equal('NOTE_CONFLICT');
    expect(response.body.error.details.current.id).to.equal(note.id);
    expect(response.body.error.details.current.content).to.equal('<p>v2</p>');
    expect(response.body.error.details.current.updated_at).to.be.a('string');
  });

  it('continues to allow updates without expectedUpdatedAt for older clients', async () => {
    const response = await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(token))
      .send({ title: 'Renamed' });
    expect(response.status).to.equal(200);
    expect(response.body.data.note.title).to.equal('Renamed');
  });

  it('validates expectedUpdatedAt format', async () => {
    const response = await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(token))
      .send({ title: 'Bad date', expectedUpdatedAt: 'not-a-date' });
    expect(response.status).to.equal(400);
  });
});
