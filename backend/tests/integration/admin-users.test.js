import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import { invalidateUserAuthCache } from '../../src/middlewares/authCache.js';
import { seedSuperAdmin } from '../../scripts/seedSuperAdmin.js';
import adminUserService from '../../src/services/adminUserService.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function makeRole(role) {
  const created = await createUserAndToken(app);
  await db('users').where({ id: created.user.id }).update({ role });
  invalidateUserAuthCache(created.user.id);
  return created;
}

async function login(email, password) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res;
}

describe('admin user management API', function () {
  let superAdmin;
  let admin;
  let moderator;
  let target;
  const SUPER_EMAIL = 'super@example.com';
  const SUPER_PASS = 'SuperSecret123!';

  before(async function () { await migrateLatest(); });
  beforeEach(async function () {
    await truncateAll();
    const seeded = await seedSuperAdmin({ email: SUPER_EMAIL, password: SUPER_PASS, name: 'Root' });
    superAdmin = { user: { id: seeded.userId }, token: (await login(SUPER_EMAIL, SUPER_PASS)).body.data.token, password: SUPER_PASS };
    admin = { ...(await makeRole('admin')), password: 'password123' };
    moderator = { ...(await makeRole('moderator')), password: 'password123' };
    target = { ...(await createUserAndToken(app)), password: 'password123' };
  });

  it('lists, searches, filters, sorts and paginates users with role-aware detail metadata', async function () {
    const note = await request(app).post('/api/notes').set(authHeader(target.token)).send({ title: 'Target secret note', content: '<p>TOP SECRET BODY</p>' }).expect(201);
    const list = await request(app).get('/api/admin/users?search=super&role=super_admin&sort=email&order=asc&limit=1').set(authHeader(admin.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.users).to.have.length(1);
    expect(list.body.data.users[0].email).to.equal(SUPER_EMAIL);
    expect(list.body.data.pagination).to.include({ page: 1, limit: 1, total: 1, hasMore: false });
    expect(list.body.data.users[0]).to.not.have.property('aiDailyLimit');

    const modDetail = await request(app).get(`/api/admin/users/${target.user.id}`).set(authHeader(moderator.token));
    expect(modDetail.status).to.equal(200);
    expect(modDetail.body.data.metadata).to.equal(null);
    expect(modDetail.body.data.user).to.not.have.property('featureFlags');

    const detail = await request(app).get(`/api/admin/users/${target.user.id}`).set(authHeader(admin.token));
    expect(detail.status).to.equal(200);
    expect(detail.body.data.metadata.counts.notes).to.equal(1);
    expect(detail.body.data.metadata).to.have.property('storageUsedBytes');
    expect(detail.body.data.metadata).to.have.property('activeSessions');
    expect(JSON.stringify(detail.body.data)).to.not.include('TOP SECRET BODY');
    expect(JSON.stringify(detail.body.data)).to.not.include('password_hash');
    expect(detail.body.data.user).to.not.have.property('password_hash');

    const forbidden = await request(app).get(`/api/admin/users/${target.user.id}`).set(authHeader(target.token));
    expect(forbidden.status).to.equal(403);
    expect((await request(app).get('/api/admin/users')).status).to.equal(401);
  });

  it('enforces step-up, role hierarchy, self/equal guards and immediate token revocation on role change', async function () {
    const noPassword = await request(app).patch(`/api/admin/users/${target.user.id}/role`).set(authHeader(admin.token)).send({ role: 'moderator' });
    expect(noPassword.status).to.equal(401);
    const badPassword = await request(app).patch(`/api/admin/users/${target.user.id}/role`).set(authHeader(admin.token)).send({ role: 'moderator', password: 'wrong-password' });
    expect(badPassword.status).to.equal(403);
    const adminGrant = await request(app).patch(`/api/admin/users/${target.user.id}/role`).set(authHeader(admin.token)).send({ role: 'admin', password: 'password123' });
    expect(adminGrant.status).to.equal(403);
    const superGrant = await request(app).patch(`/api/admin/users/${target.user.id}/role`).set(authHeader(admin.token)).send({ role: 'super_admin', password: 'password123' });
    expect(superGrant.status).to.equal(403);
    const moderatorGrant = await request(app).patch(`/api/admin/users/${target.user.id}/role`).set(authHeader(moderator.token)).send({ role: 'moderator', password: 'password123' });
    expect(moderatorGrant.status).to.equal(403);
    const equalTarget = await request(app).patch(`/api/admin/users/${moderator.user.id}/role`).set(authHeader(moderator.token)).send({ role: 'user', password: 'password123' });
    expect(equalTarget.status).to.equal(403);
    const self = await request(app).patch(`/api/admin/users/${admin.user.id}/role`).set(authHeader(admin.token)).send({ role: 'user', password: 'password123' });
    expect(self.status).to.equal(403);
    expect(self.body.error.code).to.equal('SELF_ACTION_FORBIDDEN');
    const superSelf = await request(app).patch(`/api/admin/users/${superAdmin.user.id}/role`).set(authHeader(superAdmin.token)).send({ role: 'user', password: SUPER_PASS });
    expect(superSelf.status).to.equal(403);

    const ok = await request(app).patch(`/api/admin/users/${target.user.id}/role`).set(authHeader(admin.token)).send({ role: 'moderator', password: 'password123' });
    expect(ok.status).to.equal(200);
    expect(ok.body.data.user.role).to.equal('moderator');
    const oldToken = await request(app).get('/api/users/me').set(authHeader(target.token));
    expect(oldToken.status).to.equal(401);
    const relogin = await login(target.credentials.email, target.credentials.password);
    expect(relogin.status).to.equal(200);
    expect(relogin.body.data.user.role).to.equal('moderator');
    const audit = await db('audit_logs').where({ action: 'user.role_changed' }).first();
    expect(audit).to.be.ok;
    expect(typeof audit.metadata === 'string' ? JSON.parse(audit.metadata) : audit.metadata).to.include({ from: 'user', to: 'moderator' });
  });

  it('suspends with hierarchy/time limits, blocks login and existing tokens, unsuspends and force-logs out', async function () {
    const tooLong = await request(app).post(`/api/admin/users/${target.user.id}/suspend`).set(authHeader(moderator.token)).send({ reason: 'Spam wave', until: new Date(Date.now() + 8 * 86400000).toISOString() });
    expect(tooLong.status).to.equal(403);
    const modSuspend = await request(app).post(`/api/admin/users/${target.user.id}/suspend`).set(authHeader(moderator.token)).send({ reason: 'Spam wave', until: new Date(Date.now() + 2 * 86400000).toISOString() });
    expect(modSuspend.status).to.equal(200);
    expect(modSuspend.body.data.user.status).to.equal('suspended');
    expect((await request(app).get('/api/users/me').set(authHeader(target.token))).status).to.equal(401);
    const blockedLogin = await login(target.credentials.email, target.credentials.password);
    expect(blockedLogin.status).to.equal(403);
    expect(blockedLogin.body.error.code).to.equal('ACCOUNT_SUSPENDED');
    expect(blockedLogin.body.error.message).to.include('Reason: Spam wave');

    const modUnsuspend = await request(app).post(`/api/admin/users/${target.user.id}/unsuspend`).set(authHeader(moderator.token));
    expect(modUnsuspend.status).to.equal(403);
    const adminUnsuspend = await request(app).post(`/api/admin/users/${target.user.id}/unsuspend`).set(authHeader(admin.token));
    expect(adminUnsuspend.status).to.equal(200);
    expect(adminUnsuspend.body.data.user.status).to.equal('active');
    const relogin = await login(target.credentials.email, target.credentials.password);
    expect(relogin.status).to.equal(200);
    const freshToken = relogin.body.data.token;

    const suspendSuper = await request(app).post(`/api/admin/users/${superAdmin.user.id}/suspend`).set(authHeader(admin.token)).send({ reason: 'nope' });
    expect(suspendSuper.status).to.equal(403);
    const selfSuspend = await request(app).post(`/api/admin/users/${admin.user.id}/suspend`).set(authHeader(admin.token)).send({ reason: 'self' });
    expect(selfSuspend.status).to.equal(403);

    const forced = await request(app).post(`/api/admin/users/${target.user.id}/force-logout`).set(authHeader(admin.token));
    expect(forced.status).to.equal(200);
    expect((await request(app).get('/api/users/me').set(authHeader(freshToken))).status).to.equal(401);
    const reset = await request(app).post(`/api/admin/users/${target.user.id}/force-password-reset`).set(authHeader(admin.token));
    expect(reset.status).to.equal(200);
    const resetRows = await db('password_reset_tokens').where({ user_id: target.user.id });
    expect(resetRows.length).to.be.greaterThan(0);

    const limits = await request(app).patch(`/api/admin/users/${target.user.id}/limits`).set(authHeader(admin.token)).send({ ai_daily_limit: 25, storage_limit_mb: 512 });
    expect(limits.status).to.equal(200);
    expect(limits.body.data.user).to.include({ aiDailyLimit: 25, storageLimitMb: 512 });
    const flags = await request(app).patch(`/api/admin/users/${target.user.id}/flags`).set(authHeader(admin.token)).send({ feature_flags: { beta_search: true, max_export: 10 } });
    expect(flags.status).to.equal(200);
    expect(flags.body.data.user.featureFlags).to.eql({ beta_search: true, max_export: 10 });
    const modLimits = await request(app).patch(`/api/admin/users/${target.user.id}/limits`).set(authHeader(moderator.token)).send({ ai_daily_limit: 5 });
    expect(modLimits.status).to.equal(403);
  });

  it('soft deletes with password step-up, enforces 30-day restore window, purges and audits every write', async function () {
    const noPass = await request(app).delete(`/api/admin/users/${target.user.id}`).set(authHeader(admin.token)).send({ reason: 'cleanup' });
    expect(noPass.status).to.equal(401);
    const deleted = await request(app).delete(`/api/admin/users/${target.user.id}`).set(authHeader(admin.token)).send({ password: 'password123', reason: 'cleanup' });
    expect(deleted.status).to.equal(200);
    expect(deleted.body.data.purgeAt).to.be.a('string');
    expect((await login(target.credentials.email, target.credentials.password)).body.error.code).to.equal('ACCOUNT_DELETED');
    const jobs = await db('jobs').where({ type: 'admin.purge_user' });
    expect(jobs).to.have.length(1);
    const restored = await request(app).post(`/api/admin/users/${target.user.id}/restore`).set(authHeader(admin.token));
    expect(restored.status).to.equal(200);
    expect(restored.body.data.user.status).to.equal('active');
    expect((await login(target.credentials.email, target.credentials.password)).status).to.equal(200);

    const deletedAgain = await request(app).delete(`/api/admin/users/${target.user.id}`).set(authHeader(admin.token)).send({ password: 'password123' });
    expect(deletedAgain.status).to.equal(200);
    await db('users').where({ id: target.user.id }).update({ deleted_at: new Date(Date.now() - 31 * 86400000) });
    const purged = await adminUserService.purgeDeletedUser(target.user.id);
    expect(purged.purged).to.equal(true);
    expect(await db('users').where({ id: target.user.id }).first()).to.equal(undefined);
    const purgeAudit = await db('audit_logs').where({ action: 'user.purged', target_id: String(target.user.id) }).first();
    expect(purgeAudit.actor_role).to.equal('system');

    const writes = await db('audit_logs').whereIn('action', ['user.deleted', 'user.restored', 'user.purged']).select('action');
    expect(writes.map((row) => row.action)).to.include.members(['user.deleted', 'user.restored', 'user.purged']);
    for (const row of await db('audit_logs')) {
      expect(String(row.metadata || '')).to.not.include('password123');
    }
  });
});
