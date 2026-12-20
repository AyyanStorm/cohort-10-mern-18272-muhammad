import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { hasPermission, hasRoleAtLeast, permissionsFor, ROLES } from '../../src/config/permissions.js';
import { db } from '../../src/config/db.js';
import { invalidateUserAuthCache } from '../../src/middlewares/authCache.js';
import { requirePermission } from '../../src/middlewares/rbac.js';
import accessControl from '../../src/services/accessControl.js';
import { seedSuperAdmin } from '../../scripts/seedSuperAdmin.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('RBAC foundation', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('keeps the central permission map ordered and cumulative', function () {
    expect(ROLES).to.eql(['user', 'moderator', 'admin', 'super_admin']);
    expect(hasRoleAtLeast('admin', 'moderator')).to.equal(true);
    expect(hasRoleAtLeast('user', 'moderator')).to.equal(false);
    expect(hasPermission('user', 'reports:read')).to.equal(false);
    expect(hasPermission('moderator', 'reports:read')).to.equal(true);
    expect(hasPermission('moderator', 'users:set_role')).to.equal(false);
    expect(hasPermission('admin', 'users:set_role')).to.equal(true);
    expect(hasPermission('admin', 'settings:manage')).to.equal(false);
    expect(hasPermission('super_admin', 'settings:manage')).to.equal(true);
    expect(hasPermission('super_admin', 'nonexistent:perm')).to.equal(false);
    expect(permissionsFor('admin')).to.include('reports:read').and.include('stats:read');
  });

  it('loads role and status from the database and applies demotions/suspensions immediately', async function () {
    const { user, token } = await createUserAndToken(app);
    const me = await request(app).get('/api/users/me').set(authHeader(token)).expect(200);
    expect(me.body.data.user).to.include({ role: 'user', status: 'active' });

    await db('users').where({ id: user.id }).update({ role: 'moderator' });
    invalidateUserAuthCache(user.id);
    const promoted = await request(app).get('/api/users/me').set(authHeader(token)).expect(200);
    expect(promoted.body.data.user.role).to.equal('moderator');

    await db('users').where({ id: user.id }).update({ role: 'user', status: 'suspended', suspended_reason: 'Spam review', suspended_until: new Date(Date.now() + 86400000) });
    invalidateUserAuthCache(user.id);
    const blocked = await request(app).get('/api/users/me').set(authHeader(token));
    expect(blocked.status).to.equal(403);
    expect(blocked.body.error.code).to.equal('ACCOUNT_SUSPENDED');
    expect(blocked.body.error.message).to.include('Reason: Spam review');

    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: 'password123' });
    expect(login.status).to.equal(403);
    expect(login.body.error.code).to.equal('ACCOUNT_SUSPENDED');
    expect(login.body.error.message).to.include('Your account is suspended until');
  });

  it('enforces permission middleware with default deny and logs access_denied safely', async function () {
    const { user, token } = await createUserAndToken(app);
    let nextError;
    const req = { user: { id: user.id, role: 'user' }, method: 'GET', originalUrl: '/api/admin/users', ip: '127.0.0.1', headers: { authorization: `Bearer ${token}`, 'user-agent': 'mocha' } };
    requirePermission('users:read_basic')(req, {}, (error) => { nextError = error; });
    expect(nextError.statusCode).to.equal(403);
    expect(nextError.code).to.equal('FORBIDDEN');
    await new Promise((resolve) => setTimeout(resolve, 100));
    const row = await db('audit_logs').where({ action: 'access_denied' }).orderBy('id', 'desc').first();
    expect(row).to.be.ok;
    expect(row.actor_id).to.equal(user.id);
    expect(JSON.stringify(row.metadata)).to.not.include('Bearer');
    expect(JSON.stringify(row.metadata)).to.not.include(token);
  });

  it('seeds exactly the configured super admin and promotes an existing account', async function () {
    const created = await seedSuperAdmin({ email: 'root@example.com', password: 'SuperSecret123!', name: 'Root' });
    expect(created.created).to.equal(true);
    const row = await db('users').where({ email: 'root@example.com' }).first();
    expect(row.role).to.equal('super_admin');
    const other = await createUserAndToken(app);
    const promoted = await seedSuperAdmin({ email: other.user.email.toUpperCase(), password: 'ignored-password' });
    expect(promoted.created).to.equal(false);
    expect((await db('users').where({ id: other.user.id }).first()).role).to.equal('super_admin');
    const superCount = await db('users').where({ role: 'super_admin' }).count({ count: '*' });
    expect(Number(superCount[0].count)).to.equal(2);
    let failed = false;
    try { await seedSuperAdmin({ email: 'fresh@example.com', password: 'short' }); } catch { failed = true; }
    expect(failed).to.equal(true);
  });

  it('enforces self, hierarchy, role-grant and last-super-admin safeguards', async function () {
    expect(() => accessControl.assertNotSelf({ id: 1 }, 1, 'suspend')).to.throw(/cannot suspend your own account/);
    expect(() => accessControl.assertCanManageUser({ id: 1, role: 'admin' }, { id: 2, role: 'admin' }, 'modify')).to.throw(/permission/);
    expect(() => accessControl.assertCanSetRole({ id: 1, role: 'admin' }, { id: 2, role: 'user' }, 'super_admin')).to.throw(/Only a super admin/);
    expect(() => accessControl.assertCanSetRole({ id: 1, role: 'moderator' }, { id: 2, role: 'user' }, 'moderator')).to.throw(/permission/);
    expect(() => accessControl.assertCanSuspend({ id: 1, role: 'moderator' }, { id: 2, role: 'user' }, null)).to.throw(/end date/);
    expect(() => accessControl.assertCanSuspend({ id: 1, role: 'moderator' }, { id: 2, role: 'user' }, new Date(Date.now() + 8 * 86400000))).to.throw(/7 days/);
    const root = await createUserAndToken(app);
    await db('users').where({ id: root.user.id }).update({ role: 'super_admin' });
    const rootRow = await db('users').where({ id: root.user.id }).first();
    let lastError;
    try { await accessControl.assertNotLastSuperAdmin(rootRow, 'demoted'); } catch (error) { lastError = error; }
    expect(lastError.code).to.equal('LAST_SUPER_ADMIN');
  });
});
