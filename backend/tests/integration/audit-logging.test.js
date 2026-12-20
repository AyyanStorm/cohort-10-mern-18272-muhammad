import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import { invalidateUserAuthCache } from '../../src/middlewares/authCache.js';
import auditService from '../../src/services/auditService.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function makeRole(emailPrefix, role) {
  const created = await createUserAndToken(app);
  await db('users').where({ id: created.user.id }).update({ role });
  invalidateUserAuthCache(created.user.id);
  return created;
}

describe('audit logging service and API', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('logs sanitized entries, paginates/filters for admins and scopes moderators to their own logs', async function () {
    const admin = await makeRole('admin', 'admin');
    const moderator = await makeRole('mod', 'moderator');
    const user = await createUserAndToken(app);

    await auditService.log({ actorId: admin.user.id, actorRole: 'admin', action: 'user.suspended', targetType: 'user', targetId: user.user.id, metadata: { reason: 'spam', note_content: 'SECRET NOTE BODY', password: 'hunter2', token: 'tok-secret', nested: { access_token: 'x', detail: 'ok' } }, ip: '127.0.0.1' });
    await auditService.log({ actorId: moderator.user.id, actorRole: 'moderator', action: 'report.resolved', targetType: 'report', targetId: 5, metadata: { status: 'dismissed' } });

    const all = await request(app).get('/api/admin/audit-logs?limit=1').set(authHeader(admin.token));
    expect(all.status).to.equal(200);
    expect(all.body.data.logs).to.have.length(1);
    expect(all.body.data.pagination).to.include({ page: 1, limit: 1, total: 2, hasMore: true });
    const filtered = await request(app).get('/api/admin/audit-logs?action=user.suspended').set(authHeader(admin.token));
    expect(filtered.body.data.logs).to.have.length(1);
    const row = filtered.body.data.logs[0];
    expect(row.targetId).to.equal(String(user.user.id));
    const serialized = JSON.stringify(row);
    expect(serialized).to.not.include('SECRET NOTE BODY');
    expect(serialized).to.not.include('hunter2');
    expect(serialized).to.not.include('tok-secret');
    expect(serialized).to.not.include('access_token');
    expect(row.metadata.nested.detail).to.equal('ok');

    const modLogs = await request(app).get('/api/admin/audit-logs').set(authHeader(moderator.token));
    expect(modLogs.status).to.equal(200);
    expect(modLogs.body.data.logs).to.have.length(1);
    expect(modLogs.body.data.logs[0].action).to.equal('report.resolved');

    const userDenied = await request(app).get('/api/admin/audit-logs').set(authHeader(user.token));
    expect(userDenied.status).to.equal(403);
    const unauth = await request(app).get('/api/admin/audit-logs');
    expect(unauth.status).to.equal(401);

    const patch = await request(app).patch(`/api/admin/audit-logs/${row.id}`).set(authHeader(admin.token)).send({ action: 'edited' });
    expect([403, 404, 405]).to.include(patch.status);
    const del = await request(app).delete(`/api/admin/audit-logs/${row.id}`).set(authHeader(admin.token));
    expect([403, 404, 405]).to.include(del.status);
    expect((await db('audit_logs').where({ id: row.id }).first()).action).to.equal('user.suspended');
  });

  it('streams CSV export only for super_admin and respects filters', async function () {
    const superAdmin = await makeRole('super', 'super_admin');
    const admin = await makeRole('admin', 'admin');
    await auditService.log({ actorId: superAdmin.user.id, actorRole: 'super_admin', action: 'settings.updated', targetType: 'settings', targetId: 'registration_open', metadata: { value: false } });
    await auditService.log({ actorId: admin.user.id, actorRole: 'admin', action: 'user.role_changed', targetType: 'user', targetId: 2, metadata: { from: 'user', to: 'moderator' } });

    const exported = await request(app).get('/api/admin/audit-logs/export?action=settings.updated').set(authHeader(superAdmin.token));
    expect(exported.status).to.equal(200);
    expect(exported.headers['content-type']).to.include('text/csv');
    const lines = exported.text.trim().split('\n');
    expect(lines[0]).to.include('id,created_at,actor_id');
    expect(lines).to.have.length(2);
    expect(exported.text).to.include('settings.updated');

    const forbidden = await request(app).get('/api/admin/audit-logs/export').set(authHeader(admin.token));
    expect(forbidden.status).to.equal(403);
  });
});
