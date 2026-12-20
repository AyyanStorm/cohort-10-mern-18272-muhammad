import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('projects and boards', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  it('creates a project with default board columns and tracks activity', async function () {
    const owner = await createUserAndToken(app);
    const created = await request(app)
      .post('/api/projects')
      .set(authHeader(owner.token))
      .send({ name: 'Website launch', description: 'Q1 release', deadline: '2027-01-15', color: 'teal' });
    expect(created.status).to.equal(201);
    const { project, columns, activity } = created.body.data;
    expect(project).to.include({ name: 'Website launch', status: 'active', color: 'teal', deadline: '2027-01-15', progress: 0 });
    expect(columns.map((column) => column.name)).to.deep.equal(['To Do', 'In Progress', 'Review', 'Completed']);
    expect(columns.find((column) => column.name === 'Completed').isDone).to.equal(true);
    expect(activity[0]).to.include({ action: 'project.created' });
  });

  it('assigns tasks, moves them across columns and derives completion', async function () {
    const owner = await createUserAndToken(app);
    const created = await request(app)
      .post('/api/projects')
      .set(authHeader(owner.token))
      .send({ name: 'Launch' });
    const project = created.body.data.project;
    const columns = created.body.data.columns;

    const taskResponse = await request(app)
      .post('/api/tasks')
      .set(authHeader(owner.token))
      .send({ title: 'Write announcement', project_id: project.id });
    expect(taskResponse.status).to.equal(201);
    const task = taskResponse.body.data.task;
    expect(task.project_id).to.equal(project.id);
    expect(task.board_column_id).to.equal(columns[0].id);

    const listed = await request(app)
      .get(`/api/projects/${project.id}/tasks`)
      .set(authHeader(owner.token));
    expect(listed.status).to.equal(200);
    expect(listed.body.data.tasks.map((item) => item.id)).to.include(task.id);

    const doneColumn = columns.find((column) => column.isDone);
    const moved = await request(app)
      .post(`/api/projects/${project.id}/tasks/${task.id}/move`)
      .set(authHeader(owner.token))
      .send({ columnId: doneColumn.id });
    expect(moved.status).to.equal(200);
    expect(moved.body.data.task).to.include({ status: 'completed', progress: 100, board_column_id: doneColumn.id });

    const detail = await request(app).get(`/api/projects/${project.id}`).set(authHeader(owner.token));
    expect(detail.body.data.project).to.include({ taskCount: 1, completedCount: 1, progress: 100 });

    const reopened = await request(app)
      .post(`/api/projects/${project.id}/tasks/${task.id}/move`)
      .set(authHeader(owner.token))
      .send({ columnId: columns[1].id });
    expect(reopened.body.data.task).to.include({ status: 'in_progress', board_column_id: columns[1].id });
  });

  it('manages custom columns, duplicate and archive, and isolates projects by owner', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);
    const project = (await request(app).post('/api/projects').set(authHeader(owner.token)).send({ name: 'Roadmap' })).body.data.project;

    const added = await request(app)
      .post(`/api/projects/${project.id}/columns`)
      .set(authHeader(owner.token))
      .send({ name: 'Blocked', color: 'rose' });
    expect(added.status).to.equal(201);
    const renamed = await request(app)
      .patch(`/api/projects/${project.id}/columns/${added.body.data.column.id}`)
      .set(authHeader(owner.token))
      .send({ name: 'Waiting' });
    expect(renamed.status).to.equal(200);
    expect(renamed.body.data.column.name).to.equal('Waiting');

    const duplicate = await request(app).post(`/api/projects/${project.id}/duplicate`).set(authHeader(owner.token));
    expect(duplicate.status).to.equal(201);
    expect(duplicate.body.data.project.name).to.equal('Roadmap (copy)');
    expect(duplicate.body.data.columns).to.have.length(5);

    const archived = await request(app).post(`/api/projects/${project.id}/archive`).set(authHeader(owner.token));
    expect(archived.body.data.project.archived).to.equal(true);
    const list = await request(app).get('/api/projects?archived=true').set(authHeader(owner.token));
    expect(list.body.data.projects.map((item) => item.id)).to.include(project.id);

    expect((await request(app).get(`/api/projects/${project.id}`).set(authHeader(other.token))).status).to.equal(404);
    expect((await request(app).patch(`/api/projects/${project.id}`).set(authHeader(other.token)).send({ name: 'Hijack' })).status).to.equal(404);
    expect((await request(app).delete(`/api/projects/${project.id}`).set(authHeader(other.token))).status).to.equal(404);
  });

  it('validates project fields and blocks deleting the last column', async function () {
    const owner = await createUserAndToken(app);
    const invalid = await request(app)
      .post('/api/projects')
      .set(authHeader(owner.token))
      .send({ name: '', color: 'neon', deadline: '2026-02-31' });
    expect(invalid.status).to.equal(400);

    const created = (await request(app).post('/api/projects').set(authHeader(owner.token)).send({ name: 'One' })).body.data;
    const project = created.project;
    const columns = created.columns;
    for (const column of columns.slice(0, 3)) {
      await request(app).delete(`/api/projects/${project.id}/columns/${column.id}`).set(authHeader(owner.token)).expect(200);
    }
    const last = columns[3];
    const blocked = await request(app)
      .delete(`/api/projects/${project.id}/columns/${last.id}`)
      .set(authHeader(owner.token));
    expect(blocked.status).to.equal(400);
    expect(blocked.body.error.code).to.equal('LAST_COLUMN');
  });
});
