import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('search and database view bridge', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('searches notes, tasks, projects and events universally', async function () {
    const { token } = await createUserAndToken(app);
    await request(app).post('/api/notes').set(authHeader(token)).send({ title: 'Roadmap notes', content: '<p>launch plan</p>' }).expect(201);
    await request(app).post('/api/tasks').set(authHeader(token)).send({ title: 'Roadmap review' }).expect(201);
    await request(app).post('/api/projects').set(authHeader(token)).send({ name: 'Roadmap board' }).expect(201);
    await request(app).post('/api/events').set(authHeader(token)).send({ title: 'Roadmap sync', start_at: '2026-12-22T09:00:00.000Z', end_at: '2026-12-22T10:00:00.000Z' }).expect(201);

    const universal = await request(app).get('/api/searches/universal?q=Roadmap').set(authHeader(token));
    expect(universal.status).to.equal(200);
    expect(universal.body.data.results.notes).to.have.length(1);
    expect(universal.body.data.results.tasks).to.have.length(1);
    expect(universal.body.data.results.projects).to.have.length(1);
    expect(universal.body.data.results.events).to.have.length(1);
  });

  it('creates database views and resolves filtered rows with isolation', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);
    await request(app).post('/api/notes').set(authHeader(owner.token)).send({ title: 'Alpha note', content: '<p>x</p>' }).expect(201);
    await request(app).post('/api/knowledge/wiki').set(authHeader(owner.token)).send({ title: 'Alpha wiki', content: '<p>y</p>' }).expect(201);

    const created = await request(app).post('/api/database-views').set(authHeader(owner.token)).send({ name: 'Wiki table', view_type: 'table', filters: { search: 'Alpha', note_type: 'wiki', sort: 'title' } });
    expect(created.status).to.equal(201);
    const view = created.body.data.view;
    const rows = await request(app).get(`/api/database-views/${view.id}/rows`).set(authHeader(owner.token));
    expect(rows.status).to.equal(200);
    expect(rows.body.data.rows.map((row) => row.title)).to.deep.equal(['Alpha wiki']);

    await request(app).post('/api/database-views').set(authHeader(owner.token)).send({ name: 'Wiki table' }).expect(409);
    expect((await request(app).get(`/api/database-views/${view.id}/rows`).set(authHeader(other.token))).status).to.equal(404);
    expect((await request(app).get('/api/database-views').set(authHeader(other.token))).body.data.views).to.have.length(0);
    await request(app).delete(`/api/database-views/${view.id}`).set(authHeader(owner.token)).expect(200);
  });
});
