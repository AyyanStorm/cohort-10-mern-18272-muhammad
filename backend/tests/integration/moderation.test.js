import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import { invalidateUserAuthCache } from '../../src/middlewares/authCache.js';
import { publicReportLimiter } from '../../src/middlewares/rateLimit.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function makeRole(role) {
  const created = await createUserAndToken(app);
  await db('users').where({ id: created.user.id }).update({ role });
  invalidateUserAuthCache(created.user.id);
  return created;
}

describe('moderation: public reports, note share links and admin revocation', function () {
  let user;
  let moderator;
  let admin;
  let note;
  let share;

  before(async function () { await migrateLatest(); });
  beforeEach(async function () {
    await truncateAll();
    publicReportLimiter.resetStore();
    user = await createUserAndToken(app);
    moderator = await makeRole('moderator');
    admin = await makeRole('admin');
    const noteRes = await request(app).post('/api/notes').set(authHeader(user.token)).send({ title: 'Shared guide', content: '<p>Public content here</p>' }).expect(201);
    note = noteRes.body.data.note ?? noteRes.body.data;
    const shareRes = await request(app).post(`/api/notes/${note.id}/share`).set(authHeader(user.token));
    expect(shareRes.status).to.equal(201);
    share = shareRes.body.data.share;
  });

  it('serves public share notes, accepts anonymous reports and tracks IP hashes without exposing them', async function () {
    const pub = await request(app).get(`/api/public/shares/${share.token}`);
    expect(pub.status).to.equal(200);
    expect(pub.body.data.note.title).to.equal('Shared guide');
    expect(pub.body.data.share.views).to.be.a('number');
    const second = await request(app).get(`/api/public/shares/${share.token}`);
    expect(second.body.data.share.views).to.equal(pub.body.data.share.views + 1);

    const invalid = await request(app).post(`/api/public/shares/${share.token}/report`).send({ reason: 'nonsense' });
    expect(invalid.status).to.equal(400);
    const reported = await request(app).post(`/api/public/shares/${share.token}/report`).send({ reason: 'spam', details: 'Looks like spam' });
    expect(reported.status).to.equal(201);
    const row = await db('note_reports').where({ note_share_id: share.id }).first();
    expect(row.reason).to.equal('spam');
    expect(row.status).to.equal('open');
    expect(row.reporter_ip_hash).to.have.length(64);
    expect(row.reporter_ip_hash).to.not.include('127.0.0.1');

    for (let i = 0; i < 3; i += 1) {
      expect((await request(app).post(`/api/public/shares/${share.token}/report`).send({ reason: 'other' })).status).to.equal(201);
    }
    const limited = await request(app).post(`/api/public/shares/${share.token}/report`).send({ reason: 'other' });
    expect(limited.status).to.equal(429);
  });

  it('lets moderators review/resolve reports and revoke shares, enforcing permissions and auditing writes', async function () {
    await request(app).get(`/api/public/shares/${share.token}`).expect(200);
    await request(app).post(`/api/public/shares/${share.token}/report`).send({ reason: 'abuse', details: 'Bad stuff' }).expect(201);
    expect((await request(app).get('/api/admin/reports').set(authHeader(user.token))).status).to.equal(403);
    expect((await request(app).get('/api/admin/reports')).status).to.equal(401);
    const list = await request(app).get('/api/admin/reports?status=open').set(authHeader(moderator.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.reports).to.have.length(1);
    const report = list.body.data.reports[0];
    expect(report.notePreview.title).to.equal('Shared guide');
    expect(report.share.token).to.equal(share.token);
    expect(report.owner.id).to.equal(user.user.id);

    const resolved = await request(app).patch(`/api/admin/reports/${report.id}`).set(authHeader(moderator.token)).send({ status: 'actioned' });
    expect(resolved.status).to.equal(200);
    expect(resolved.body.data.report.status).to.equal('actioned');
    expect(resolved.body.data.report.resolvedBy).to.equal(moderator.user.id);
    const again = await request(app).patch(`/api/admin/reports/${report.id}`).set(authHeader(moderator.token)).send({ status: 'dismissed' });
    expect(again.status).to.equal(409);

    const shares = await request(app).get('/api/admin/shares').set(authHeader(moderator.token));
    expect(shares.status).to.equal(200);
    expect(shares.body.data.shares.map((s) => s.id)).to.include(share.id);
    expect(shares.body.data.shares[0].owner.id).to.equal(user.user.id);
    expect(shares.body.data.shares[0].views).to.be.greaterThan(0);

    const revoked = await request(app).delete(`/api/admin/shares/${share.id}`).set(authHeader(moderator.token));
    expect(revoked.status).to.equal(200);
    expect((await request(app).get(`/api/public/shares/${share.token}`)).status).to.equal(404);
    expect((await db('audit_logs').where({ action: 'share.revoked' })).length).to.equal(1);
    expect((await db('audit_logs').where({ action: 'report.resolved' })).length).to.equal(1);
    expect((await request(app).get('/api/admin/shares').set(authHeader(user.token))).status).to.equal(403);
  });

  it('allows owners to list and revoke their own share links and keeps public share API read-only', async function () {
    const own = await request(app).get(`/api/notes/${note.id}/shares`).set(authHeader(user.token));
    expect(own.status).to.equal(200);
    expect(own.body.data.shares).to.have.length(1);
    const other = await createUserAndToken(app);
    expect((await request(app).get(`/api/notes/${note.id}/shares`).set(authHeader(other.token))).status).to.equal(404);
    const revoke = await request(app).delete(`/api/notes/${note.id}/shares/${share.id}`).set(authHeader(user.token));
    expect(revoke.status).to.equal(200);
    expect((await request(app).get(`/api/public/shares/${share.token}`)).status).to.equal(404);
    expect((await request(app).patch(`/api/public/shares/${share.token}`).send({ title: 'hacked' })).status).to.equal(404);
  });
});
