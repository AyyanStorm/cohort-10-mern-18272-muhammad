import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('template workflows', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('creates board templates and applies them as projects with columns', async function () {
    const { token } = await createUserAndToken(app);
    const created = await request(app)
      .post('/api/templates')
      .set(authHeader(token))
      .send({
        name: 'Sprint board',
        kind: 'board',
        description: 'Two-week sprint',
        data: { columns: [{ name: 'Backlog' }, { name: 'Building' }, { name: 'Done', isDone: true }] },
      });
    expect(created.status).to.equal(201);
    const template = created.body.data.template;
    expect(template).to.include({ name: 'Sprint board', kind: 'board', description: 'Two-week sprint' });
    expect(template.data.columns).to.have.length(3);

    const filtered = await request(app).get('/api/templates?kind=board').set(authHeader(token));
    expect(filtered.body.data.templates.map((item) => item.id)).to.include(template.id);
    const noteOnly = await request(app).get('/api/templates?kind=note').set(authHeader(token));
    expect(noteOnly.body.data.templates).to.have.length(0);

    const applied = await request(app).post(`/api/templates/${template.id}/apply`).set(authHeader(token));
    expect(applied.status).to.equal(201);
    expect(applied.body.data.project.project.name).to.equal('Sprint board');
    expect(applied.body.data.project.columns.map((column) => column.name)).to.deep.equal(['Backlog', 'Building', 'Done']);
    expect(applied.body.data.project.columns.find((column) => column.name === 'Done').isDone).to.equal(true);
  });

  it('prevents applying note templates and isolates ownership', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);
    const noteTemplate = (await request(app).post('/api/templates').set(authHeader(owner.token)).send({ name: 'Meeting', title: 'Standup', content: '<p>Notes</p>' })).body.data.template;
    const notApplicable = await request(app).post(`/api/templates/${noteTemplate.id}/apply`).set(authHeader(owner.token));
    expect(notApplicable.status).to.equal(400);
    expect(notApplicable.body.error.code).to.equal('TEMPLATE_NOT_APPLICABLE');
    expect((await request(app).post(`/api/templates/${noteTemplate.id}/apply`).set(authHeader(other.token))).status).to.equal(404);
    const badKind = await request(app).post('/api/templates').set(authHeader(owner.token)).send({ name: 'Unknown', kind: 'other' });
    expect(badKind.status).to.equal(400);
  });
});
