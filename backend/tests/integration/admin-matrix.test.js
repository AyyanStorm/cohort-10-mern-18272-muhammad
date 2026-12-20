import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import { invalidateUserAuthCache } from '../../src/middlewares/authCache.js';
import { adminRateLimiter } from '../../src/middlewares/rateLimit.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

const PASSWORD = 'password123';
const ROLES = ['user', 'moderator', 'admin', 'super_admin'];

async function makeRole(role) {
  const created = await createUserAndToken(app);
  if (role !== 'user') {
    await db('users').where({ id: created.user.id }).update({ role });
    invalidateUserAuthCache(created.user.id);
  }
  return { ...created, role };
}

async function freshUser() {
  const created = await createUserAndToken(app);
  return { ...created, password: PASSWORD };
}

async function freshNoteAndShare(owner) {
  const noteRes = await request(app).post('/api/notes').set(authHeader(owner.token)).send({ title: 'Matrix note', content: '<p>Content for matrix</p>' }).expect(201);
  const note = noteRes.body.data.note ?? noteRes.body.data;
  const shareRes = await request(app).post(`/api/notes/${note.id}/share`).set(authHeader(owner.token)).expect(201);
  return { note, share: shareRes.body.data.share };
}

function withValidDefaults() {
  return {
    announcements: { message: 'Matrix notice', type: 'info', startsAt: null, endsAt: null, active: true },
    settings: { maintenance_mode: false, password: PASSWORD },
    support: { reason: 'Matrix test support access reason is long enough.', password: PASSWORD },
  };
}

const ROUTES = [
  { method: 'get', path: '/api/admin/audit-logs', allowed: ['moderator', 'admin', 'super_admin'] },
  { method: 'get', path: '/api/admin/audit-logs/export', allowed: ['super_admin'] },
  { method: 'get', path: '/api/admin/users', allowed: ['moderator', 'admin', 'super_admin'] },
  {
    method: 'get', path: () => '/api/admin/users/:id', allowed: ['moderator', 'admin', 'super_admin'],
    prepare: async () => ({ path: `/api/admin/users/${(await freshUser()).user.id}` }),
  },
  {
    method: 'patch', path: () => '/api/admin/users/:id/role', allowed: ['admin', 'super_admin'],
    prepare: async (actor) => { const t = await freshUser(); return { path: `/api/admin/users/${t.user.id}/role`, body: { role: 'moderator', password: PASSWORD }, actor }; },
  },
  {
    method: 'post', path: () => '/api/admin/users/:id/suspend', allowed: ['moderator', 'admin', 'super_admin'],
    prepare: async () => { const t = await freshUser(); return { path: `/api/admin/users/${t.user.id}/suspend`, body: { reason: 'Matrix suspension', until: new Date(Date.now() + 2 * 86400000).toISOString() } }; },
  },
  {
    method: 'post', path: () => '/api/admin/users/:id/unsuspend', allowed: ['admin', 'super_admin'],
    prepare: async () => { const t = await freshUser(); await db('users').where({ id: t.user.id }).update({ status: 'suspended', suspended_reason: 'matrix' }); return { path: `/api/admin/users/${t.user.id}/unsuspend` }; },
  },
  {
    method: 'post', path: () => '/api/admin/users/:id/force-logout', allowed: ['admin', 'super_admin'],
    prepare: async () => { const t = await freshUser(); return { path: `/api/admin/users/${t.user.id}/force-logout` }; },
  },
  {
    method: 'post', path: () => '/api/admin/users/:id/force-password-reset', allowed: ['admin', 'super_admin'],
    prepare: async () => { const t = await freshUser(); return { path: `/api/admin/users/${t.user.id}/force-password-reset` }; },
  },
  {
    method: 'patch', path: () => '/api/admin/users/:id/limits', allowed: ['admin', 'super_admin'],
    prepare: async () => { const t = await freshUser(); return { path: `/api/admin/users/${t.user.id}/limits`, body: { ai_daily_limit: 10, storage_limit_mb: 256 } }; },
  },
  {
    method: 'patch', path: () => '/api/admin/users/:id/flags', allowed: ['admin', 'super_admin'],
    prepare: async () => { const t = await freshUser(); return { path: `/api/admin/users/${t.user.id}/flags`, body: { feature_flags: { matrix: true } } }; },
  },
  {
    method: 'delete', path: () => '/api/admin/users/:id', allowed: ['admin', 'super_admin'],
    prepare: async () => { const t = await freshUser(); return { path: `/api/admin/users/${t.user.id}`, body: { password: PASSWORD, reason: 'matrix' } }; },
  },
  {
    method: 'post', path: () => '/api/admin/users/:id/restore', allowed: ['admin', 'super_admin'],
    prepare: async () => { const t = await freshUser(); await db('users').where({ id: t.user.id }).update({ status: 'deleted', deleted_at: new Date() }); return { path: `/api/admin/users/${t.user.id}/restore` }; },
  },
  { method: 'get', path: '/api/admin/stats', allowed: ['admin', 'super_admin'] },
  { method: 'get', path: '/api/admin/jobs', allowed: ['admin', 'super_admin'] },
  {
    method: 'post', path: () => '/api/admin/jobs/:id/retry', allowed: ['admin', 'super_admin'],
    prepare: async () => { const [id] = await db('jobs').insert({ type: 'ai.tag', payload: '{}', status: 'failed', attempts: 3, last_error: 'boom', run_after: new Date() }); return { path: `/api/admin/jobs/${id}/retry` }; },
  },
  {
    method: 'delete', path: () => '/api/admin/jobs/:id', allowed: ['admin', 'super_admin'],
    prepare: async () => { const [id] = await db('jobs').insert({ type: 'ai.tag', payload: '{}', status: 'failed', attempts: 3, last_error: 'boom', run_after: new Date() }); return { path: `/api/admin/jobs/${id}` }; },
  },
  { method: 'get', path: '/api/admin/announcements', allowed: ['admin', 'super_admin'] },
  {
    method: 'post', path: '/api/admin/announcements', allowed: ['admin', 'super_admin'],
    prepare: async () => ({ body: withValidDefaults().announcements }),
  },
  {
    method: 'patch', path: () => '/api/admin/announcements/:id', allowed: ['admin', 'super_admin'],
    prepare: async (actor) => { const [id] = await db('announcements').insert({ message: 'Edit me', type: 'info', created_by: actor.user.id, active: true }); return { path: `/api/admin/announcements/${id}`, body: { message: 'Edited' } }; },
  },
  {
    method: 'delete', path: () => '/api/admin/announcements/:id', allowed: ['admin', 'super_admin'],
    prepare: async (actor) => { const [id] = await db('announcements').insert({ message: 'Delete me', type: 'info', created_by: actor.user.id, active: true }); return { path: `/api/admin/announcements/${id}` }; },
  },
  { method: 'get', path: '/api/admin/settings', allowed: ['super_admin'] },
  {
    method: 'patch', path: '/api/admin/settings', allowed: ['super_admin'],
    prepare: async () => ({ body: withValidDefaults().settings }),
  },
  { method: 'get', path: '/api/admin/reports', allowed: ['moderator', 'admin', 'super_admin'] },
  {
    method: 'patch', path: () => '/api/admin/reports/:id', allowed: ['moderator', 'admin', 'super_admin'],
    prepare: async () => {
      const owner = await freshUser();
      const { share } = await freshNoteAndShare(owner);
      const [id] = await db('note_reports').insert({ note_share_id: share.id, reporter_ip_hash: 'a'.repeat(64), reason: 'spam', details: 'matrix', status: 'open' });
      return { path: `/api/admin/reports/${id}`, body: { status: 'dismissed' } };
    },
  },
  { method: 'get', path: '/api/admin/shares', allowed: ['moderator', 'admin', 'super_admin'] },
  {
    method: 'delete', path: () => '/api/admin/shares/:id', allowed: ['moderator', 'admin', 'super_admin'],
    prepare: async () => { const owner = await freshUser(); const { share } = await freshNoteAndShare(owner); return { path: `/api/admin/shares/${share.id}` }; },
  },
  {
    method: 'post', path: () => '/api/admin/users/:id/support-access', allowed: ['admin', 'super_admin'],
    prepare: async () => { const t = await freshUser(); return { path: `/api/admin/users/${t.user.id}/support-access`, body: withValidDefaults().support }; },
  },
  {
    method: 'delete', path: () => '/api/admin/support-access/:grantId', allowed: ['admin', 'super_admin'],
    prepare: async (actor) => {
      const t = await freshUser();
      const [id] = await db('support_access_grants').insert({ admin_id: actor.user.id, target_user_id: t.user.id, reason: 'Matrix test grant for revocation', granted_at: new Date(), expires_at: new Date(Date.now() + 1800000) });
      return { path: `/api/admin/support-access/${id}` };
    },
  },
  {
    method: 'get', path: () => '/api/admin/support/users/:id/notes', allowed: ['admin', 'super_admin'],
    prepare: async (actor) => {
      const t = await freshUser();
      await db('support_access_grants').insert({ admin_id: actor.user.id, target_user_id: t.user.id, reason: 'Matrix test grant for reading notes', granted_at: new Date(), expires_at: new Date(Date.now() + 1800000) });
      return { path: `/api/admin/support/users/${t.user.id}/notes` };
    },
  },
  {
    method: 'get', path: () => '/api/admin/support/users/:id/notes/:noteId', allowed: ['admin', 'super_admin'],
    prepare: async (actor) => {
      const t = await freshUser();
      const noteRes = await request(app).post('/api/notes').set(authHeader(t.token)).send({ title: 'Support note', content: '<p>Body</p>' }).expect(201);
      const note = noteRes.body.data.note ?? noteRes.body.data;
      await db('support_access_grants').insert({ admin_id: actor.user.id, target_user_id: t.user.id, reason: 'Matrix test grant for reading one note', granted_at: new Date(), expires_at: new Date(Date.now() + 1800000) });
      return { path: `/api/admin/support/users/${t.user.id}/notes/${note.id}` };
    },
  },
];

function placeholderPath(route) {
  const raw = typeof route.path === 'function' ? route.path() : route.path;
  return raw.replace(/:(id|grantId|noteId)/g, '1');
}

describe('role x endpoint matrix for every /api/admin route', function () {
  let actors;

  before(async function () { await migrateLatest(); });
  beforeEach(async function () {
    await truncateAll();
    await db('app_settings').insert([
      { key: 'registration_open', value: JSON.stringify(true) },
      { key: 'ai_global_enabled', value: JSON.stringify(true) },
      { key: 'default_ai_daily_limit', value: JSON.stringify(50) },
      { key: 'maintenance_mode', value: JSON.stringify(false) },
      { key: 'support_access_disabled', value: JSON.stringify(false) },
    ]).catch(() => {});
    actors = {};
    for (const role of ROLES) actors[role] = await makeRole(role);
  });

  it('returns 401 without auth for every admin route', async function () {
    for (const route of ROUTES) {
      adminRateLimiter.resetStore();
      const res = await request(app)[route.method](placeholderPath(route)).send({});
      expect(res.status, `${route.method.toUpperCase()} ${placeholderPath(route)}`).to.equal(401);
    }
  });

  it('returns 403 for every role below the required permission and 2xx for every allowed role', async function () {
    const failures = [];
    for (const route of ROUTES) {
      for (const role of ROLES) {
        adminRateLimiter.resetStore();
        const label = `${route.method.toUpperCase()} ${typeof route.path === 'function' ? route.path().replace(/:[a-zA-Z]+/g, ':x') : route.path} as ${role}`;
        if (!route.allowed.includes(role)) {
          const res = await request(app)[route.method](placeholderPath(route)).set(authHeader(actors[role].token)).send({});
          if (res.status !== 403) failures.push(`${label}: expected 403, got ${res.status} ${JSON.stringify(res.body?.error?.code || '')}`);
          continue;
        }
        const actor = actors[role];
        const prepared = route.prepare ? await route.prepare(actor) : {};
        const path = prepared.path || placeholderPath(route);
        const req = request(app)[route.method](path).set(authHeader(actor.token));
        const res = prepared.body ? await req.send(prepared.body) : await req;
        if (!(res.status >= 200 && res.status < 300)) {
          failures.push(`${label}: expected 2xx, got ${res.status} ${JSON.stringify(res.body?.error?.message || res.body?.error?.code || '')}`);
        }
      }
    }
    expect(failures, failures.join('\n')).to.deep.equal([]);
  });

  it('rate-limits /api/admin/* more strictly than normal writes and logs access_denied rows', async function () {
    adminRateLimiter.resetStore();
    let limited = false;
    for (let i = 0; i < 80; i += 1) {
      const res = await request(app).get('/api/admin/users').set(authHeader(actors.admin.token));
      if (res.status === 429) { limited = true; break; }
    }
    expect(limited).to.equal(true);
    adminRateLimiter.resetStore();
    const denied = await request(app).get('/api/admin/users').set(authHeader(actors.user.token));
    expect(denied.status).to.equal(403);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const row = await db('audit_logs').where({ action: 'access_denied' }).first();
    expect(row).to.be.ok;
  });

  it('keeps audit logs append-only through the API and protects the last super admin', async function () {
    await db('audit_logs').insert({ actor_id: null, actor_role: 'system', action: 'test.entry', target_type: 'test', target_id: '1', metadata: JSON.stringify({ ok: true }) });
    const row = await db('audit_logs').where({ action: 'test.entry' }).first();
    const superAdmin = actors.super_admin;
    for (const [method, path] of [['patch', `/api/admin/audit-logs/${row.id}`], ['delete', `/api/admin/audit-logs/${row.id}`], ['post', '/api/admin/audit-logs']]) {
      adminRateLimiter.resetStore();
      const res = await request(app)[method](path).set(authHeader(superAdmin.token)).send({ action: 'tampered' });
      expect(res.status, `${method} ${path}`).to.be.oneOf([404, 405]);
    }
    adminRateLimiter.resetStore();
    const selfDelete = await request(app).delete(`/api/admin/users/${superAdmin.user.id}`).set(authHeader(superAdmin.token)).send({ password: PASSWORD });
    expect(selfDelete.status).to.equal(403);
    adminRateLimiter.resetStore();
    const selfDemote = await request(app).patch(`/api/admin/users/${superAdmin.user.id}/role`).set(authHeader(superAdmin.token)).send({ role: 'admin', password: PASSWORD });
    expect(selfDemote.status).to.equal(403);
    expect(await db('audit_logs').where({ id: row.id }).first()).to.be.ok;
  });
});
