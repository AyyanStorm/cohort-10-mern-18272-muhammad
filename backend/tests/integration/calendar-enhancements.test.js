import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('calendar enhancements', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('stores recurrence/reminder fields and expands recurring events in range', async function () {
    const { token } = await createUserAndToken(app);
    const created = await request(app)
      .post('/api/events')
      .set(authHeader(token))
      .send({
        title: 'Daily standup',
        start_at: '2026-12-01T09:00:00.000Z',
        end_at: '2026-12-01T09:30:00.000Z',
        recurrence_rule: 'daily',
        recurrence_until: '2026-12-05',
        reminder_minutes: 15,
      });
    expect(created.status).to.equal(201);
    const event = created.body.data.event;
    expect(event).to.include({ recurrenceRule: 'daily', recurrenceUntil: '2026-12-05', reminderMinutes: 15 });

    const list = await request(app)
      .get('/api/events?from=2026-12-03T00:00:00.000Z&to=2026-12-06T00:00:00.000Z')
      .set(authHeader(token));
    expect(list.status).to.equal(200);
    const titles = list.body.data.events.filter((item) => item.id === event.id);
    expect(titles).to.have.length(3);
    expect(titles[0].startAt.slice(0, 10)).to.equal('2026-12-03');
    expect(titles[0].occurrenceId).to.be.a('string');

    const invalid = await request(app)
      .post('/api/events')
      .set(authHeader(token))
      .send({ title: 'Bad', start_at: '2026-12-01T09:00:00.000Z', end_at: '2026-12-01T10:00:00.000Z', recurrence_rule: 'hourly' });
    expect(invalid.status).to.equal(400);

    const dragged = await request(app)
      .patch(`/api/events/${event.id}`)
      .set(authHeader(token))
      .send({ start_at: '2026-12-02T09:00:00.000Z', end_at: '2026-12-02T09:30:00.000Z' });
    expect(dragged.status).to.equal(200);
    expect(dragged.body.data.event.startAt).to.equal('2026-12-02T09:00:00.000Z');
  });
});
