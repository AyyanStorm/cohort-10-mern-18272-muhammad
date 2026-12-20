import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('project views and overview', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('creates default saved views and an overview for a project', async function () {
    const { token } = await createUserAndToken(app);
    const created = await request(app).post('/api/projects').set(authHeader(token)).send({ name: 'Views' });
    expect(created.status).to.equal(201);
    const { project, views } = created.body.data;
    expect(views.map((view) => view.type)).to.deep.equal(['table', 'list', 'timeline', 'calendar', 'gantt']);
    expect(views.find((view) => view.isDefault).type).to.equal('table');
    expect(created.body.data.overview).to.include({ total: 0, completed: 0 });
  });

  it('supports saved view CRUD, default switching, validation and ownership', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);
    const { project } = (await request(app).post('/api/projects').set(authHeader(owner.token)).send({ name: 'CRUD' })).body.data;

    const created = await request(app)
      .post(`/api/projects/${project.id}/views`)
      .set(authHeader(owner.token))
      .send({ name: 'High priority', type: 'list', config: { status: 'pending', priority: 'high', sort: 'priority' }, isDefault: true });
    expect(created.status).to.equal(201);
    const view = created.body.data.view;
    expect(view).to.include({ name: 'High priority', type: 'list', isDefault: true });
    expect(view.config).to.deep.equal({ status: 'pending', priority: 'high', sort: 'priority' });

    const listed = await request(app).get(`/api/projects/${project.id}/views`).set(authHeader(owner.token));
    expect(listed.body.data.views.filter((item) => item.isDefault)).to.have.length(1);
    expect(listed.body.data.views.find((item) => item.isDefault).id).to.equal(view.id);

    const updated = await request(app)
      .patch(`/api/projects/${project.id}/views/${view.id}`)
      .set(authHeader(owner.token))
      .send({ name: 'Due soon', config: { sort: 'due_date' } });
    expect(updated.status).to.equal(200);
    expect(updated.body.data.view).to.include({ name: 'Due soon', type: 'list' });
    expect(updated.body.data.view.config).to.deep.equal({ sort: 'due_date' });

    const invalid = await request(app)
      .post(`/api/projects/${project.id}/views`)
      .set(authHeader(owner.token))
      .send({ name: 'Bad', type: 'mindmap' });
    expect(invalid.status).to.equal(400);
    expect((await request(app).delete(`/api/projects/${project.id}/views/${view.id}`).set(authHeader(other.token))).status).to.equal(404);

    const removed = await request(app).delete(`/api/projects/${project.id}/views/${view.id}`).set(authHeader(owner.token));
    expect(removed.status).to.equal(200);
  });

  it('computes overview counts from project tasks', async function () {
    const { token } = await createUserAndToken(app);
    const { project, columns } = (await request(app).post('/api/projects').set(authHeader(token)).send({ name: 'Stats' })).body.data;
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const soon = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const range = `2026-01-01 to 2027-12-31`;

    await request(app).post('/api/tasks').set(authHeader(token)).send({ title: 'Overdue', project_id: project.id, due_date: yesterday, priority: 'high', date_range: range }).expect(201);
    await request(app).post('/api/tasks').set(authHeader(token)).send({ title: 'Soon', project_id: project.id, due_date: soon, date_range: range }).expect(201);
    const doneTask = await request(app).post('/api/tasks').set(authHeader(token)).send({ title: 'Done', project_id: project.id, date_range: range });
    await request(app).post(`/api/projects/${project.id}/tasks/${doneTask.body.data.task.id}/move`).set(authHeader(token)).send({ columnId: columns.find((c) => c.isDone).id }).expect(200);

    const detail = await request(app).get(`/api/projects/${project.id}`).set(authHeader(token));
    expect(detail.body.data.overview).to.include({ total: 3, completed: 1, overdue: 1, dueSoon: 1, highPriority: 1 });
    expect(detail.body.data.overview.byColumn.find((row) => row.columnId === columns[0].id).count).to.be.greaterThan(0);
  });
});
