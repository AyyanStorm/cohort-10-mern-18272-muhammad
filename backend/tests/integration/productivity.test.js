import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('productivity planning', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('tracks focus sessions, habits with streaks and journal entries', async function () {
    const { token } = await createUserAndToken(app);
    const today = '2026-12-20';
    const focus = await request(app).post('/api/productivity/focus').set(authHeader(token)).send({ label: 'Deep work', duration_minutes: 25, started_at: `${today}T09:00:00.000Z` });
    expect(focus.status).to.equal(201);

    const habit = await request(app).post('/api/productivity/habits').set(authHeader(token)).send({ name: 'Read 20 pages', color: 'green' });
    expect(habit.status).to.equal(201);
    const habitId = habit.body.data.habit.id;
    await request(app).post(`/api/productivity/habits/${habitId}/toggle`).set(authHeader(token)).send({ date: '2026-12-19' }).expect(200);
    const toggled = await request(app).post(`/api/productivity/habits/${habitId}/toggle`).set(authHeader(token)).send({ date: today });
    expect(toggled.body.data.completed).to.equal(true);
    expect(toggled.body.data.habit.streak).to.equal(2);

    const journal = await request(app).put('/api/productivity/journal').set(authHeader(token)).send({ date: today, mood: 4, energy: 3, gratitude: 'Focused morning' });
    expect(journal.status).to.equal(200);
    await request(app).put('/api/productivity/journal').set(authHeader(token)).send({ date: today, mood: 5, energy: 4, gratitude: 'Updated' }).expect(200);
    const loaded = await request(app).get(`/api/productivity/journal?date=${today}`).set(authHeader(token));
    expect(loaded.body.data.journal).to.include({ mood: 5, energy: 4, gratitude: 'Updated' });

    const overview = await request(app).get(`/api/productivity/overview?date=${today}`).set(authHeader(token));
    expect(overview.status).to.equal(200);
    expect(overview.body.data.overview.focusMinutes).to.equal(25);
    expect(overview.body.data.overview.habits[0].doneToday).to.equal(true);

    const stats = await request(app).get(`/api/productivity/stats?date=${today}&days=30`).set(authHeader(token));
    expect(stats.status).to.equal(200);
    expect(stats.body.data.stats.totalSessions).to.equal(1);
    expect(stats.body.data.stats.heatmap).to.have.length(30);
    expect(stats.body.data.stats.averageMood).to.equal(5);
  });

  it('isolates productivity data between users', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);
    const habit = await request(app).post('/api/productivity/habits').set(authHeader(owner.token)).send({ name: 'Private habit' });
    const id = habit.body.data.habit.id;
    expect((await request(app).post(`/api/productivity/habits/${id}/toggle`).set(authHeader(other.token)).send({ date: '2026-12-20' })).status).to.equal(404);
    expect((await request(app).delete(`/api/productivity/habits/${id}`).set(authHeader(other.token))).status).to.equal(404);
    const list = await request(app).get('/api/productivity/habits').set(authHeader(other.token));
    expect(list.body.data.habits).to.have.length(0);
  });
});
