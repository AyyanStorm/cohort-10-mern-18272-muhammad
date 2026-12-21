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

describe('break-glass support access and user-facing access log', function () {
  const SUPER_EMAIL = 'support-super@example.com';
  const SUPER_PASS = 'SuperSecret123!';
  const REASON = 'Investigating a reported sync issue on this account.';
  let superAdmin;
  let admin;
  let moderator;
  let target;
  let other;
  let targetNote;
  let otherNote;

  before(async function () { await migrateLatest(); });
  beforeEach(async function () {
    await truncateAll();
    await db('app_settings').where({ key: 'support_access_disabled' }).update({ value: JSON.stringify(false) });
    const seeded = await seedSuperAdmin({ email: SUPER_EMAIL, password: SUPER_PASS, name: 'Root' });
    superAdmin = { user: { id: seeded.userId }, token: (await login(SUPER_EMAIL, SUPER_PASS)).body.data.token };
    admin = await makeRole('admin');
    moderator = await makeRole('moderator');
    target = await createUserAndToken(app);
    other = await createUserAndToken(app);
    const n1 = await request(app).post('/api/notes').set(authHeader(target.token)).send({ title: 'Target private', content: '<p>PRIVATE SUPPORT CONTENT</p>' }).expect(201);
    targetNote = n1.body.data.note ?? n1.body.data;
    const n2 = await request(app).post('/api/notes').set(authHeader(other.token)).send({ title: 'Other private', content: '<p>OTHER PRIVATE</p>' }).expect(201);
    otherNote = n2.body.data.note ?? n2.body.data;
  });

  it('requires reason >= 20 chars and password step-up, creates 30 minute grant, notifies target and exposes access log', async function () {
    const shortReason = await request(app).post(`/api/admin/users/${target.user.id}/support-access`).set(authHeader(admin.token)).send({ reason: 'too short', password: 'password123' });
    expect(shortReason.status).to.equal(400);
    const noPass = await request(app).post(`/api/admin/users/${target.user.id}/support-access`).set(authHeader(admin.token)).send({ reason: REASON });
    expect(noPass.status).to.equal(401);
    const badPass = await request(app).post(`/api/admin/users/${target.user.id}/support-access`).set(authHeader(admin.token)).send({ reason: REASON, password: 'wrong' });
    expect(badPass.status).to.equal(403);
    const self = await request(app).post(`/api/admin/users/${admin.user.id}/support-access`).set(authHeader(admin.token)).send({ reason: REASON, password: 'password123' });
    expect(self.status).to.equal(403);
    const mod = await request(app).post(`/api/admin/users/${target.user.id}/support-access`).set(authHeader(moderator.token)).send({ reason: REASON, password: 'password123' });
    expect(mod.status).to.equal(403);

    const grantRes = await request(app).post(`/api/admin/users/${target.user.id}/support-access`).set(authHeader(admin.token)).send({ reason: REASON, password: 'password123' });
    expect(grantRes.status).to.equal(201);
    const grant = grantRes.body.data.grant;
    expect(grant.reason).to.equal(REASON);
    const diff = new Date(grant.expiresAt).getTime() - new Date(grant.grantedAt).getTime();
    expect(diff).to.equal(30 * 60 * 1000);

    const note = await db('notifications').where({ user_id: target.user.id, type: 'support_access' }).first();
    expect(note).to.be.ok;
    expect(note.body).to.equal(`An administrator accessed your notes for support. Reason: ${REASON}`);

    const log = await request(app).get('/api/users/me/access-log').set(authHeader(target.token));
    expect(log.status).to.equal(200);
    expect(log.body.data.entries).to.have.length(1);
    expect(log.body.data.entries[0]).to.include({ adminRole: 'admin', reason: REASON });
    const otherLog = await request(app).get('/api/users/me/access-log').set(authHeader(other.token));
    expect(otherLog.body.data.entries).to.have.length(0);

    const audit = await db('audit_logs').where({ action: 'support_access.granted' }).first();
    expect(audit).to.be.ok;
    expect(JSON.stringify(audit.metadata)).to.include('Investigating');
    expect(JSON.stringify(audit.metadata)).to.not.include('password123');
  });

  it('allows read-only note viewing during an active grant, logs views, blocks edits and other users', async function () {
    await request(app).post(`/api/admin/users/${target.user.id}/support-access`).set(authHeader(admin.token)).send({ reason: REASON, password: 'password123' }).expect(201);
    const list = await request(app).get(`/api/admin/support/users/${target.user.id}/notes`).set(authHeader(admin.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.notes.map((n) => n.id)).to.include(targetNote.id);
    const detail = await request(app).get(`/api/admin/support/users/${target.user.id}/notes/${targetNote.id}`).set(authHeader(admin.token));
    expect(detail.status).to.equal(200);
    expect(detail.body.data.note.content).to.include('PRIVATE SUPPORT CONTENT');
    expect(detail.body.data.note.readOnly).to.equal(true);
    const viewAudit = await db('audit_logs').where({ action: 'support_access.note_viewed' }).first();
    expect(viewAudit).to.be.ok;

    const editAttempt = await request(app).put(`/api/notes/${targetNote.id}`).set(authHeader(admin.token)).send({ title: 'Changed' });
    expect(editAttempt.status).to.be.oneOf([403, 404]);
    const deleteAttempt = await request(app).delete(`/api/notes/${targetNote.id}`).set(authHeader(admin.token));
    expect(deleteAttempt.status).to.be.oneOf([403, 404]);
    expect((await request(app).delete(`/api/admin/support/users/${target.user.id}/notes/${targetNote.id}`).set(authHeader(admin.token))).status).to.equal(404);
    expect((await request(app).patch(`/api/admin/support/users/${target.user.id}/notes/${targetNote.id}`).set(authHeader(admin.token)).send({ title: 'x' })).status).to.equal(404);

    expect((await request(app).get(`/api/admin/support/users/${target.user.id}/notes`).set(authHeader(moderator.token))).status).to.equal(403);
    expect((await request(app).get(`/api/admin/support/users/${target.user.id}/notes`).set(authHeader(target.token))).status).to.equal(403);
    expect((await request(app).get(`/api/admin/support/users/${other.user.id}/notes`).set(authHeader(admin.token))).status).to.equal(403);
    expect((await request(app).get(`/api/admin/support/users/${target.user.id}/notes/${otherNote.id}`).set(authHeader(admin.token))).status).to.equal(404);
  });

  it('expires grants, supports early revocation and respects the global disable switch', async function () {
    const first = await request(app).post(`/api/admin/users/${target.user.id}/support-access`).set(authHeader(admin.token)).send({ reason: REASON, password: 'password123' }).expect(201);
    const revoked = await request(app).delete(`/api/admin/support-access/${first.body.data.grant.id}`).set(authHeader(admin.token));
    expect(revoked.status).to.equal(200);
    expect((await request(app).get(`/api/admin/support/users/${target.user.id}/notes`).set(authHeader(admin.token))).status).to.equal(403);

    const second = await request(app).post(`/api/admin/users/${target.user.id}/support-access`).set(authHeader(admin.token)).send({ reason: REASON, password: 'password123' }).expect(201);
    await db('support_access_grants').where({ id: second.body.data.grant.id }).update({ expires_at: new Date(Date.now() - 1000) });
    expect((await request(app).get(`/api/admin/support/users/${target.user.id}/notes/${targetNote.id}`).set(authHeader(admin.token))).status).to.equal(403);

    await request(app).post(`/api/admin/users/${target.user.id}/support-access`).set(authHeader(admin.token)).send({ reason: REASON, password: 'password123' }).expect(201);
    const disable = await request(app).patch('/api/admin/settings').set(authHeader(superAdmin.token)).send({ support_access_disabled: true, password: SUPER_PASS });
    expect(disable.status).to.equal(200);
    const disabledRequest = await request(app).post(`/api/admin/users/${target.user.id}/support-access`).set(authHeader(admin.token)).send({ reason: REASON, password: 'password123' });
    expect(disabledRequest.status).to.equal(403);
    expect(disabledRequest.body.error.code).to.equal('SUPPORT_ACCESS_DISABLED');
    const disabledRead = await request(app).get(`/api/admin/support/users/${target.user.id}/notes`).set(authHeader(admin.token));
    expect(disabledRead.status).to.equal(403);
    await db('app_settings').where({ key: 'support_access_disabled' }).update({ value: JSON.stringify(false) });
  });
});
