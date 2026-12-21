import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import { db } from '../../src/config/db.js';
import aiPlatform from '../../src/services/aiPlatform.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function createNote(token, body) {
  return request(app).post('/api/notes').set(authHeader(token)).send(body);
}

describe('AI platform endpoints (P4.1)', function () {
  this.timeout(30000);

  let owner;
  let originalEnabled;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    originalEnabled = env.ai.enabled;
    env.ai.enabled = true;
    owner = await createUserAndToken(app);
  });

  afterEach(function () {
    env.ai.enabled = originalEnabled;
  });

  it('reports status and an empty usage ledger for a new user', async function () {
    const response = await request(app).get('/api/ai/status').set(authHeader(owner.token));
    expect(response.status).to.equal(200);
    expect(response.body.data.enabled).to.equal(true);
    expect(response.body.data.provider).to.equal('local');
    expect(response.body.data.localFallback).to.equal(true);
    expect(response.body.data.remoteConfigured).to.equal(false);
    expect(response.body.data.dailyLimit).to.equal(50);
    expect(response.body.data.usedToday).to.equal(0);
    expect(response.body.data.remaining).to.equal(50);
    expect(response.body.data.index.notes.chunks).to.equal(0);

    const usage = await request(app).get('/api/ai/usage').set(authHeader(owner.token));
    expect(usage.status).to.equal(200);
    expect(usage.body.data.usage).to.deep.equal([]);
    expect(usage.body.data.summary.callsThisMonth).to.equal(0);
  });

  it('returns 401 without a session and supports the opt-out flag', async function () {
    const anonymous = await request(app).get('/api/ai/status');
    expect(anonymous.status).to.equal(401);

    await db('users').where({ id: owner.user.id }).update({ ai_suggestions_enabled: false });
    const status = await request(app).get('/api/ai/status').set(authHeader(owner.token));
    expect(status.status).to.equal(200);
    expect(status.body.data.enabled).to.equal(false);
    expect(status.body.data.userEnabled).to.equal(false);
    expect(status.body.data.reason).to.equal('AI_OPT_IN_REQUIRED');

    const rebuild = await request(app).post('/api/ai/index/rebuild').set(authHeader(owner.token));
    expect(rebuild.status).to.equal(403);
    expect(rebuild.body.error.code).to.equal('AI_OPT_IN_REQUIRED');
  });

  it('honours the server kill switch and returns a clear error', async function () {
    env.ai.enabled = false;
    const status = await request(app).get('/api/ai/status').set(authHeader(owner.token));
    expect(status.status).to.equal(200);
    expect(status.body.data.enabled).to.equal(false);
    expect(status.body.data.serverEnabled).to.equal(false);

    const rebuild = await request(app).post('/api/ai/index/rebuild').set(authHeader(owner.token));
    expect(rebuild.status).to.equal(503);
    expect(rebuild.body.error.code).to.equal('AI_DISABLED');

    const result = await aiPlatform
      .runAi({
        userId: owner.user.id,
        feature: 'test',
        input: { text: 'hello' },
        local: () => 'ok',
        cache: false,
      })
      .catch((error) => error);
    expect(result.statusCode).to.equal(503);
    expect(result.code).to.equal('AI_DISABLED');
  });

  it('rebuilds a local index for owned notes only and excludes locked notes', async function () {
    const first = await createNote(owner.token, {
      title: 'Product roadmap notes',
      content: '<p>The roadmap covers onboarding, billing and reporting milestones for the team.</p>',
    });
    const second = await createNote(owner.token, {
      title: 'Private locked journal',
      content: '<p>Very secret locked entry that must never be indexed for AI.</p>',
    });
    await db('notes').where({ id: second.body.data.note.id }).update({ lock_password_hash: 'hashed-lock' });

    const other = await createUserAndToken(app);
    await createNote(other.token, {
      title: 'Other user private note',
      content: '<p>Other user content should never appear in this index.</p>',
    });

    const rebuild = await request(app).post('/api/ai/index/rebuild').set(authHeader(owner.token));
    expect(rebuild.status).to.equal(200);
    expect(rebuild.body.data.counts.notes).to.equal(1);
    expect(rebuild.body.data.counts.skippedLocked).to.equal(1);
    expect(rebuild.body.data.counts.chunks).to.be.greaterThan(0);
    expect(rebuild.body.data.index.notes.sources).to.equal(1);

    const rows = await db('ai_embeddings').where({ user_id: owner.user.id });
    expect(rows.every((row) => row.source_id === first.body.data.note.id)).to.equal(true);
    expect(rows.some((row) => row.source_id === second.body.data.note.id)).to.equal(false);

    const otherRows = await db('ai_embeddings').where({ user_id: other.user.id });
    expect(otherRows).to.have.length(0);
  });

  it('caches deterministic responses and records usage without double counting cached calls', async function () {
    const input = { text: 'Summarize the weekly engineering update' };
    const local = () => ({ answer: 'Deterministic local answer' });

    const first = await aiPlatform.runAi({ userId: owner.user.id, feature: 'unit_test', input, local });
    expect(first.meta.cached).to.equal(false);
    expect(first.meta.provider).to.equal('local');
    expect(first.meta.local).to.equal(true);

    const second = await aiPlatform.runAi({ userId: owner.user.id, feature: 'unit_test', input, local });
    expect(second.meta.cached).to.equal(true);
    expect(second.result).to.deep.equal(first.result);

    const rows = await db('ai_usage').where({ user_id: owner.user.id }).orderBy('id');
    expect(rows).to.have.length(2);
    expect(rows.filter((row) => row.cached)).to.have.length(1);
    expect(Number(rows[0].cost_usd)).to.equal(0);

    const status = await request(app).get('/api/ai/status').set(authHeader(owner.token));
    expect(status.body.data.usedToday).to.equal(1);
    expect(status.body.data.cachedToday).to.equal(1);

    const usage = await request(app).get('/api/ai/usage').set(authHeader(owner.token));
    expect(usage.body.data.usage).to.have.length(2);
    expect(usage.body.data.summary.usedToday).to.equal(1);
    expect(usage.body.data.summary.costThisMonthUsd).to.equal(0);
  });

  it('enforces the per-user daily quota and returns 429 when exhausted', async function () {
    await db('users').where({ id: owner.user.id }).update({ ai_daily_limit: 1 });
    const local = (input) => `echo:${input.text}`;
    const first = await aiPlatform.runAi({
      userId: owner.user.id,
      feature: 'quota_test',
      input: { text: 'one' },
      local,
      cache: false,
    });
    expect(first.meta.cached).to.equal(false);

    const blocked = await aiPlatform
      .runAi({
        userId: owner.user.id,
        feature: 'quota_test',
        input: { text: 'two' },
        local,
        cache: false,
      })
      .catch((error) => error);
    expect(blocked.statusCode).to.equal(429);
    expect(blocked.code).to.equal('AI_QUOTA_EXCEEDED');

    const status = await request(app).get('/api/ai/status').set(authHeader(owner.token));
    expect(status.body.data.dailyLimit).to.equal(1);
    expect(status.body.data.usedToday).to.equal(1);
    expect(status.body.data.remaining).to.equal(0);
    expect(status.body.data.reason).to.equal('AI_QUOTA_EXCEEDED');
  });
});
