import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import db, { migrateLatest, truncateAll } from '../helpers/db.js';

describe('events API', function () {
  this.timeout(25000);
  let user;

  before(async () => {
    await migrateLatest();
  });

  beforeEach(async () => {
    await truncateAll();
    user = await createUserAndToken(app);
  });

  after(async () => {
    await truncateAll();
  });

  const createEvent = (overrides = {}) =>
    request(app)
      .post('/api/events')
      .set(authHeader(user.token))
      .send({
        title: 'Team planning',
        start_at: '2026-12-20T09:00:00.000Z',
        end_at: '2026-12-20T10:00:00.000Z',
        timezone: 'Asia/Karachi',
        ...overrides,
      });

  it('creates and lists events with link metadata', async () => {
    const note = await request(app)
      .post('/api/notes')
      .set(authHeader(user.token))
      .send({ title: 'Launch checklist', content: '<p>Steps</p>' });
    const noteId = note.body.data.note.id;

    const task = await request(app)
      .post('/api/tasks')
      .set(authHeader(user.token))
      .send({ title: 'Prepare slides' });
    const taskId = task.body.data.task.id;

    const response = await createEvent({
      description: 'Quarterly review',
      location: 'Room 4',
      color: 'green',
      task_id: taskId,
      note_id: noteId,
    });
    expect(response.status).to.equal(201);
    expect(response.body.data.event).to.include({
      title: 'Team planning',
      description: 'Quarterly review',
      location: 'Room 4',
      color: 'green',
      allDay: false,
      timezone: 'Asia/Karachi',
      taskId,
      noteId,
    });
    expect(response.body.data.event.task).to.deep.equal({ id: taskId, title: 'Prepare slides' });
    expect(response.body.data.event.note).to.deep.equal({ id: noteId, title: 'Launch checklist' });

    const list = await request(app)
      .get('/api/events')
      .query({ from: '2026-12-01T00:00:00.000Z', to: '2026-12-31T23:59:59.000Z' })
      .set(authHeader(user.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.events).to.have.length(1);
    expect(list.body.data.events[0].title).to.equal('Team planning');
  });

  it('supports all-day events and rejects an end before the start', async () => {
    const allDay = await createEvent({
      title: 'Holiday',
      all_day: true,
      start_at: '2026-12-24T19:00:00.000Z',
      end_at: '2026-12-25T19:00:00.000Z',
      timezone: 'Asia/Karachi',
    });
    expect(allDay.status).to.equal(201);
    expect(allDay.body.data.event.allDay).to.equal(true);

    const invalid = await createEvent({
      start_at: '2026-12-20T10:00:00.000Z',
      end_at: '2026-12-20T09:00:00.000Z',
    });
    expect(invalid.status).to.equal(400);
    expect(invalid.body.error.code).to.equal('INVALID_EVENT_RANGE');
  });

  it('validates timezone, color and linked records', async () => {
    const badZone = await createEvent({ timezone: 'Mars/Olympus' });
    expect(badZone.status).to.equal(400);

    const badColor = await createEvent({ color: 'neon' });
    expect(badColor.status).to.equal(400);

    const other = await createUserAndToken(app, { email: 'other@example.com' });
    const otherTask = await request(app)
      .post('/api/tasks')
      .set(authHeader(other.token))
      .send({ title: 'Private task' });
    const linked = await createEvent({ task_id: otherTask.body.data.task.id });
    expect(linked.status).to.equal(404);
    expect(linked.body.error.code).to.equal('TASK_NOT_FOUND');
  });

  it('filters ranges using overlap and returns upcoming events', async () => {
    await createEvent({
      title: 'Long conference',
      start_at: '2026-12-18T09:00:00.000Z',
      end_at: '2026-12-22T18:00:00.000Z',
    });
    await createEvent({
      title: 'December meeting',
      start_at: '2026-12-27T09:00:00.000Z',
      end_at: '2026-12-27T10:00:00.000Z',
    });
    await createEvent({
      title: 'January kickoff',
      start_at: '2027-01-04T09:00:00.000Z',
      end_at: '2027-01-04T10:00:00.000Z',
    });

    const december = await request(app)
      .get('/api/events')
      .query({ from: '2026-12-19T00:00:00.000Z', to: '2026-12-28T00:00:00.000Z' })
      .set(authHeader(user.token));
    expect(december.status).to.equal(200);
    expect(december.body.data.events.map((event) => event.title)).to.deep.equal([
      'Long conference',
      'December meeting',
    ]);

    const upcoming = await request(app)
      .get('/api/events/upcoming')
      .query({ from: '2026-12-21T00:00:00.000Z', limit: 2 })
      .set(authHeader(user.token));
    expect(upcoming.status).to.equal(200);
    expect(upcoming.body.data.events.map((event) => event.title)).to.deep.equal([
      'Long conference',
      'December meeting',
    ]);
  });

  it('updates, deletes and isolates events between users', async () => {
    const created = await createEvent();
    const id = created.body.data.event.id;

    const patch = await request(app)
      .patch(`/api/events/${id}`)
      .set(authHeader(user.token))
      .send({ title: 'Updated planning', all_day: true, task_id: null });
    expect(patch.status).to.equal(200);
    expect(patch.body.data.event.title).to.equal('Updated planning');
    expect(patch.body.data.event.allDay).to.equal(true);

    const other = await createUserAndToken(app, { email: 'other2@example.com' });
    const denied = await request(app)
      .patch(`/api/events/${id}`)
      .set(authHeader(other.token))
      .send({ title: 'Hijacked' });
    expect(denied.status).to.equal(404);

    const removed = await request(app)
      .delete(`/api/events/${id}`)
      .set(authHeader(user.token));
    expect(removed.status).to.equal(204);

    const missing = await request(app)
      .get(`/api/events/${id}`)
      .set(authHeader(user.token));
    expect(missing.status).to.equal(404);
  });

  it('unlinks events when a linked task or note is hard-deleted', async () => {
    const task = await request(app)
      .post('/api/tasks')
      .set(authHeader(user.token))
      .send({ title: 'Temporary task' });
    const taskId = task.body.data.task.id;
    const created = await createEvent({ task_id: taskId });
    expect(created.status).to.equal(201);
    const eventId = created.body.data.event.id;

    await db('tasks').where({ id: taskId }).del();
    const event = await request(app)
      .get(`/api/events/${eventId}`)
      .set(authHeader(user.token));
    expect(event.status).to.equal(200);
    expect(event.body.data.event.taskId).to.equal(null);
    expect(event.body.data.event.task).to.equal(null);
  });
});
