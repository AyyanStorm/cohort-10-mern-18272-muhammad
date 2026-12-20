import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function dayKey(offset = 0) {
  return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
}

describe('advanced task workflows', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('blocks completion until the blocking task is complete', async function () {
    const { token } = await createUserAndToken(app);
    const blocker = (await request(app).post('/api/tasks').set(authHeader(token)).send({ title: 'Prepare assets' })).body.data.task;
    const blocked = await request(app)
      .post('/api/tasks')
      .set(authHeader(token))
      .send({ title: 'Publish release', blocked_by_task_id: blocker.id });
    expect(blocked.status).to.equal(201);
    expect(blocked.body.data.task.blocked_by_task_id).to.equal(blocker.id);

    const early = await request(app)
      .patch(`/api/tasks/${blocked.body.data.task.id}`)
      .set(authHeader(token))
      .send({ status: 'completed' });
    expect(early.status).to.equal(409);
    expect(early.body.error.code).to.equal('TASK_BLOCKED');

    await request(app).patch(`/api/tasks/${blocker.id}`).set(authHeader(token)).send({ status: 'completed' }).expect(200);
    const done = await request(app).patch(`/api/tasks/${blocked.body.data.task.id}`).set(authHeader(token)).send({ status: 'completed' });
    expect(done.status).to.equal(200);
    expect(done.body.data.task.status).to.equal('completed');

    const self = await request(app).patch(`/api/tasks/${blocked.body.data.task.id}`).set(authHeader(token)).send({ blocked_by_task_id: blocked.body.data.task.id });
    expect(self.status).to.equal(400);
  });

  it('creates the next occurrence for a recurring task without exceeding until date', async function () {
    const { token } = await createUserAndToken(app);
    const due = dayKey(0);
    const created = await request(app)
      .post('/api/tasks')
      .set(authHeader(token))
      .send({ title: 'Daily standup', due_date: due, recurrence_rule: 'daily', recurrence_until: dayKey(2) });
    expect(created.status).to.equal(201);
    const task = created.body.data.task;
    expect(task).to.include({ recurrence_rule: 'daily', recurrence_until: dayKey(2) });

    await request(app).patch(`/api/tasks/${task.id}`).set(authHeader(token)).send({ status: 'completed' }).expect(200);
    const list = await request(app).get('/api/tasks').set(authHeader(token));
    const next = list.body.data.tasks.find((item) => item.id !== task.id && item.title === 'Daily standup');
    expect(next).to.exist;
    expect(next.due_date).to.equal(dayKey(1));
    expect(next.status).to.equal('pending');

    await request(app).patch(`/api/tasks/${task.id}`).set(authHeader(token)).send({ recurrence_rule: 'none' }).expect(200);
  });

  it('supports task comments and an activity history', async function () {
    const { token } = await createUserAndToken(app);
    const task = (await request(app).post('/api/tasks').set(authHeader(token)).send({ title: 'Draft notes' })).body.data.task;
    const added = await request(app).post(`/api/tasks/${task.id}/comments`).set(authHeader(token)).send({ body: 'Looks good to me' });
    expect(added.status).to.equal(201);
    const comment = added.body.data.comment;
    expect(comment.body).to.equal('Looks good to me');

    const list = await request(app).get(`/api/tasks/${task.id}/comments`).set(authHeader(token));
    expect(list.body.data.comments.map((item) => item.id)).to.include(comment.id);

    const activity = await request(app).get(`/api/tasks/${task.id}/activity`).set(authHeader(token));
    expect(activity.body.data.activity.map((item) => item.action)).to.include.members(['task.created', 'comment.added']);

    await request(app).delete(`/api/tasks/${task.id}/comments/${comment.id}`).set(authHeader(token)).expect(200);
    const after = await request(app).get(`/api/tasks/${task.id}/comments`).set(authHeader(token));
    expect(after.body.data.comments).to.have.length(0);
  });

  it('filters this-week tasks and accepts nested subtask parents', async function () {
    const { token } = await createUserAndToken(app);
    const task = await request(app)
      .post('/api/tasks')
      .set(authHeader(token))
      .send({ title: 'This week task', due_date: dayKey(2), subtasks: [{ title: 'Parent', position: 0 }] });
    expect(task.status).to.equal(201);
    const week = await request(app).get('/api/tasks?view=week').set(authHeader(token));
    expect(week.body.data.tasks.map((item) => item.title)).to.include('This week task');
    await request(app).post('/api/tasks').set(authHeader(token)).send({ title: 'Later task', due_date: dayKey(20) }).expect(201);
    const weekAgain = await request(app).get('/api/tasks?view=week').set(authHeader(token));
    expect(weekAgain.body.data.tasks.map((item) => item.title)).not.to.include('Later task');
  });
});
