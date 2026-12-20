import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import { invalidateUserAuthCache } from '../../src/middlewares/authCache.js';
import { seedSuperAdmin } from '../../scripts/seedSuperAdmin.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function makeRole(role) {
  const created = await createUserAndToken(app);
  await db('users').where({ id: created.user.id }).update({ role });
  invalidateUserAuthCache(created.user.id);
  return created;
}

async function login(email, password) {
  return request(app).post('/api/auth/login').send({ email, password });
}

describe('admin operations: settings enforcement, announcements, stats and jobs', function () {
  const SUPER_EMAIL = 'ops-super@example.com';
  const SUPER_PASS = 'SuperSecret123!';
  let superAdmin;
  let admin;
  let user;

  before(async function () { await migrateLatest(); });
  beforeEach(async function () {
    await truncateAll();
    await db('app_settings').del();
    await db('app_settings').insert([
      { key: 'registration_open', value: JSON.stringify(true) },
      { key: 'ai_global_enabled', value: JSON.stringify(true) },
      { key: 'default_ai_daily_limit', value: JSON.stringify(50) },
      { key: 'maintenance_mode', value: JSON.stringify(false) },
      { key: 'support_access_disabled', value: JSON.stringify(false) },
    ]);
    const seeded = await seedSuperAdmin({ email: SUPER_EMAIL, password: SUPER_PASS, name: 'Ops Root' });
    superAdmin = { user: { id: seeded.userId }, token: (await login(SUPER_EMAIL, SUPER_PASS)).body.data.token };
    admin = { ...(await makeRole('admin')) };
    user = { ...(await createUserAndToken(app)), password: 'password123' };
  });

  it('enforces super_admin-only settings with password step-up and applies registration and maintenance settings', async function () {
    expect((await request(app).get('/api/admin/settings')).status).to.equal(401);
    expect((await request(app).get('/api/admin/settings').set(authHeader(admin.token))).status).to.equal(403);
    const initial = await request(app).get('/api/admin/settings').set(authHeader(superAdmin.token));
    expect(initial.status).to.equal(200);
    expect(initial.body.data.settings).to.include({ registration_open: true, ai_global_enabled: true, default_ai_daily_limit: 50, maintenance_mode: false });

    const noPass = await request(app).patch('/api/admin/settings').set(authHeader(superAdmin.token)).send({ registration_open: false });
    expect(noPass.status).to.equal(401);
    const badPass = await request(app).patch('/api/admin/settings').set(authHeader(superAdmin.token)).send({ registration_open: false, password: 'wrong' });
    expect(badPass.status).to.equal(403);
    const closed = await request(app).patch('/api/admin/settings').set(authHeader(superAdmin.token)).send({ registration_open: false, password: SUPER_PASS });
    expect(closed.status).to.equal(200);
    expect(closed.body.data.settings.registration_open).to.equal(false);
    const signup = await request(app).post('/api/auth/signup').send({ name: 'Late User', email: 'late@example.com', password: 'password123' });
    expect(signup.status).to.equal(403);
    expect(signup.body.error.code).to.equal('REGISTRATION_CLOSED');
    const reopened = await request(app).patch('/api/admin/settings').set(authHeader(superAdmin.token)).send({ registration_open: true, password: SUPER_PASS });
    expect(reopened.status).to.equal(200);
    expect((await request(app).post('/api/auth/signup').send({ name: 'Late User', email: 'late@example.com', password: 'password123' })).status).to.equal(201);

    const maintenance = await request(app).patch('/api/admin/settings').set(authHeader(superAdmin.token)).send({ maintenance_mode: true, password: SUPER_PASS });
    expect(maintenance.status).to.equal(200);
    const blockedWrite = await request(app).post('/api/notes').set(authHeader(user.token)).send({ title: 'Should block', content: 'nope' });
    expect(blockedWrite.status).to.equal(503);
    expect(blockedWrite.body.error.code).to.equal('MAINTENANCE_MODE');
    const allowedRead = await request(app).get('/api/notes').set(authHeader(user.token));
    expect(allowedRead.status).to.equal(200);
    const adminWrite = await request(app).post('/api/notes').set(authHeader(admin.token)).send({ title: 'Admin during maintenance', content: 'ok' });
    expect(adminWrite.status).to.equal(201);
    const off = await request(app).patch('/api/admin/settings').set(authHeader(superAdmin.token)).send({ maintenance_mode: false, password: SUPER_PASS });
    expect(off.status).to.equal(200);
    const audit = await db('audit_logs').where({ action: 'settings.updated' });
    expect(audit.length).to.be.greaterThan(0);
  });

  it('blocks every AI endpoint when the global AI kill switch is off', async function () {
    const note = await request(app).post('/api/notes').set(authHeader(user.token)).send({ title: 'AI note', content: 'Some readable content for AI suggestions to consider.' }).expect(201);
    const kill = await request(app).patch('/api/admin/settings').set(authHeader(superAdmin.token)).send({ ai_global_enabled: false, password: SUPER_PASS });
    expect(kill.status).to.equal(200);
    const noteId = note.body.data.note?.id ?? note.body.data.id;
    const refresh = await request(app).post(`/api/notes/${noteId}/ai/refresh`).set(authHeader(user.token));
    expect(refresh.status).to.equal(403);
    expect(refresh.body.error.code).to.equal('AI_DISABLED');
    const accept = await request(app).post(`/api/notes/${noteId}/ai/accept`).set(authHeader(user.token)).send({});
    expect(accept.status).to.equal(403);
    const dismiss = await request(app).post(`/api/notes/${noteId}/ai/dismiss`).set(authHeader(user.token));
    expect(dismiss.status).to.equal(403);
  });

  it('serves active announcements to logged-in users and manages announcements with audit rows', async function () {
    expect((await request(app).get('/api/admin/announcements').set(authHeader(user.token))).status).to.equal(403);
    const created = await request(app).post('/api/admin/announcements').set(authHeader(admin.token)).send({ message: 'Planned maintenance tonight', type: 'maintenance' });
    expect(created.status).to.equal(201);
    const expired = await request(app).post('/api/admin/announcements').set(authHeader(admin.token)).send({ message: 'Old notice', type: 'info', startsAt: new Date(Date.now() - 3 * 86400000).toISOString(), endsAt: new Date(Date.now() - 86400000).toISOString() });
    expect(expired.status).to.equal(201);
    const active = await request(app).get('/api/announcements/active').set(authHeader(user.token));
    expect(active.status).to.equal(200);
    expect(active.body.data.announcements.map((a) => a.message)).to.include('Planned maintenance tonight');
    expect(active.body.data.announcements.map((a) => a.message)).to.not.include('Old notice');
    expect((await request(app).get('/api/announcements/active')).status).to.equal(401);
    const listed = await request(app).get('/api/admin/announcements?limit=1').set(authHeader(admin.token));
    expect(listed.status).to.equal(200);
    expect(listed.body.data.pagination).to.include({ page: 1, limit: 1, total: 2, hasMore: true });
    const updated = await request(app).patch(`/api/admin/announcements/${created.body.data.announcement.id}`).set(authHeader(admin.token)).send({ active: false });
    expect(updated.status).to.equal(200);
    expect(updated.body.data.announcement.active).to.equal(false);
    expect((await request(app).delete(`/api/admin/announcements/${created.body.data.announcement.id}`).set(authHeader(admin.token))).status).to.equal(200);
    const audits = await db('audit_logs').whereIn('action', ['announcement.created', 'announcement.updated', 'announcement.deleted']);
    expect(audits.length).to.equal(4);
  });

  it('returns stats and queue job management with retry/discard', async function () {
    await request(app).post('/api/notes').set(authHeader(user.token)).send({ title: 'Stat note', content: 'body' }).expect(201);
    const stats = await request(app).get('/api/admin/stats').set(authHeader(admin.token));
    expect(stats.status).to.equal(200);
    expect(stats.body.data).to.have.all.keys('signupsPerDay', 'dau', 'wau', 'totalNotes', 'storageBytes', 'aiCallsPerDay', 'aiFailuresPerDay', 'jobs', 'errorRate');
    expect(stats.body.data.totalNotes).to.equal(1);
    expect(stats.body.data.signupsPerDay).to.have.length(30);
    expect((await request(app).get('/api/admin/stats').set(authHeader(user.token))).status).to.equal(403);

    const [jobId] = await db('jobs').insert({ type: 'ai.tag', payload: JSON.stringify({ noteId: 1, userId: 1 }), status: 'failed', attempts: 3, last_error: 'boom', run_after: new Date() });
    const jobs = await request(app).get('/api/admin/jobs').set(authHeader(admin.token));
    expect(jobs.status).to.equal(200);
    expect(jobs.body.data.jobs.map((j) => j.id)).to.include(jobId);
    const retry = await request(app).post(`/api/admin/jobs/${jobId}/retry`).set(authHeader(admin.token));
    expect(retry.status).to.equal(200);
    expect((await db('jobs').where({ id: jobId }).first()).status).to.equal('queued');
    await db('jobs').where({ id: jobId }).update({ status: 'failed' });
    const discard = await request(app).delete(`/api/admin/jobs/${jobId}`).set(authHeader(admin.token));
    expect(discard.status).to.equal(200);
    expect(await db('jobs').where({ id: jobId }).first()).to.equal(undefined);
    const audits = await db('audit_logs').whereIn('action', ['job.retried', 'job.discarded']);
    expect(audits).to.have.length(2);
  });
});
