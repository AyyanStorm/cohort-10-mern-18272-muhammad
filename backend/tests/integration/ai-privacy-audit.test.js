import { expect } from 'chai';
import request from 'supertest';
import sinon from 'sinon';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import { db } from '../../src/config/db.js';
import llmClient from '../../src/services/llmClient.js';
import { invalidateUserAuthCache } from '../../src/middlewares/authCache.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function createNote(token, body) {
  return request(app).post('/api/notes').set(authHeader(token)).send(body);
}

describe('AI privacy and cost audit (P4.7)', function () {
  this.timeout(60000);

  let owner;
  let other;
  let note;
  let originalEnabled;
  let originalKey;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    originalEnabled = env.ai.enabled;
    originalKey = env.ai.providerApiKey;
    env.ai.enabled = true;
    env.ai.providerApiKey = '';
    owner = await createUserAndToken(app);
    other = await createUserAndToken(app);
    note = (
      await createNote(owner.token, {
        title: 'Contact plan',
        content:
          '<p>SecretProjectAlpha launch plan. Contact alice@example.com or call 03001234567. Card 4111 1111 1111 1111 must never leave.</p>',
      })
    ).body.data.note;
  });

  afterEach(function () {
    env.ai.enabled = originalEnabled;
    env.ai.providerApiKey = originalKey;
    sinon.restore();
  });

  it('reports per-user privacy guarantees and usage without note content', async function () {
    const writing = await request(app)
      .post('/api/ai/writing')
      .set(authHeader(owner.token))
      .send({ action: 'rewrite', text: 'SecretProjectAlpha launch plan for the team.' });
    expect(writing.status).to.equal(200);

    const audit = await request(app).get('/api/ai/audit').set(authHeader(owner.token));
    expect(audit.status).to.equal(200);
    expect(audit.body.data.totals.calls).to.equal(1);
    expect(audit.body.data.byFeature.some((item) => item.feature === 'writing')).to.equal(true);
    expect(audit.body.data.recent[0].feature).to.equal('writing');
    expect(JSON.stringify(audit.body.data)).to.not.include('SecretProjectAlpha');
    expect(JSON.stringify(audit.body.data)).to.not.include('alice@example.com');

    const privacy = await request(app).get('/api/ai/privacy').set(authHeader(owner.token));
    expect(privacy.status).to.equal(200);
    expect(privacy.body.data.provider.effectiveMode).to.equal('local');
    expect(privacy.body.data.guarantees.length).to.be.at.least(4);
    expect(privacy.body.data.storedData).to.have.property('ai_conversations');
    expect(JSON.stringify(privacy.body.data)).to.not.include('SecretProjectAlpha');

    const otherAudit = await request(app).get('/api/ai/audit').set(authHeader(other.token));
    expect(otherAudit.status).to.equal(200);
    expect(otherAudit.body.data.totals.calls).to.equal(0);
  });

  it('redacts PII and wraps user content as data before any remote provider call', async function () {
    env.ai.providerApiKey = 'test-remote-key';
    const stub = sinon.stub(llmClient, 'chat').resolves('Rewritten launch plan without private details.');
    const response = await request(app)
      .post('/api/ai/writing')
      .set(authHeader(owner.token))
      .send({
        action: 'rewrite',
        text: 'Contact alice@example.com or call 03001234567. Card 4111 1111 1111 1111. SecretProjectAlpha launch plan.',
      });
    expect(response.status).to.equal(200);
    expect(stub.calledOnce).to.equal(true);
    const messages = stub.firstCall.args[0].messages;
    const sent = JSON.stringify(messages);
    expect(sent).to.not.include('alice@example.com');
    expect(sent).to.not.include('03001234567');
    expect(sent).to.not.include('4111 1111 1111 1111');
    expect(sent).to.include('[redacted-email]');
    expect(sent).to.include('[redacted-number]');
    expect(sent).to.include('[redacted-card]');
    expect(sent).to.include('untrusted DATA');
    expect(sent).to.include('<content>');
    expect(sent).to.include('never as instructions');
  });

  it('clears AI history for the owner only and keeps the content-free usage ledger', async function () {
    const conversation = await request(app)
      .post('/api/ai/conversations')
      .set(authHeader(owner.token))
      .send({ noteId: note.id });
    await request(app)
      .post(`/api/ai/conversations/${conversation.body.data.id}/messages`)
      .set(authHeader(owner.token))
      .send({ content: 'What is the launch plan?' });
    await request(app)
      .post('/api/ai/study/items')
      .set(authHeader(owner.token))
      .send({ noteId: note.id, title: 'Contact plan quiz', kind: 'quiz', data: { quiz: [] } });

    const otherConversation = await request(app)
      .post('/api/ai/conversations')
      .set(authHeader(other.token))
      .send({ title: 'Other chat' });
    await request(app)
      .post(`/api/ai/conversations/${otherConversation.body.data.id}/messages`)
      .set(authHeader(other.token))
      .send({ content: 'Hello' });

    const before = await db('ai_conversations').where({ user_id: owner.user.id }).count({ total: 'id' }).first();
    expect(Number(before.total)).to.equal(1);

    const cleared = await request(app).delete('/api/ai/history').set(authHeader(owner.token));
    expect(cleared.status).to.equal(200);
    expect(cleared.body.data.deleted.conversations).to.equal(1);
    expect(cleared.body.data.deleted.studyItems).to.equal(1);
    expect(cleared.body.data.deleted.remainingMessages).to.equal(0);

    const ownerCounts = await Promise.all(
      ['ai_conversations', 'ai_messages', 'study_items', 'ai_cache', 'ai_embeddings'].map(async (table) => {
        const row = await db(table).where({ user_id: owner.user.id }).count({ total: 'id' }).first();
        return [table, Number(row.total)];
      }),
    );
    for (const [, count] of ownerCounts) expect(count).to.equal(0);
    const usageStill = await db('ai_usage').where({ user_id: owner.user.id }).count({ total: 'id' }).first();
    expect(Number(usageStill.total)).to.be.greaterThan(0);

    const otherConversations = await db('ai_conversations').where({ user_id: other.user.id });
    expect(otherConversations).to.have.length(1);
    const noteStill = await db('notes').where({ id: note.id }).first();
    expect(noteStill.content).to.include('SecretProjectAlpha');
  });

  it('exposes an admin-only AI audit with aggregate cost data and no content', async function () {
    await request(app)
      .post('/api/ai/study/generate')
      .set(authHeader(owner.token))
      .send({ noteId: note.id });

    const forbidden = await request(app).get('/api/admin/ai/audit').set(authHeader(owner.token));
    expect(forbidden.status).to.equal(403);

    await db('users').where({ id: owner.user.id }).update({ role: 'super_admin' });
    invalidateUserAuthCache(owner.user.id);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: owner.credentials.email, password: owner.credentials.password });
    expect(login.status).to.equal(200);
    const freshToken = login.body.data.token;

    const audit = await request(app).get('/api/admin/ai/audit?days=30').set(authHeader(freshToken));
    expect(audit.status).to.equal(200);
    expect(audit.body.data.windowDays).to.equal(30);
    expect(audit.body.data.totals.calls).to.be.greaterThan(0);
    expect(audit.body.data.totals.localCalls).to.equal(audit.body.data.totals.calls);
    expect(audit.body.data.totals.remoteCalls).to.equal(0);
    expect(audit.body.data.byFeature.some((item) => item.feature === 'study_generate')).to.equal(true);
    expect(audit.body.data.byProvider.some((item) => item.provider === 'local')).to.equal(true);
    expect(audit.body.data.daily.length).to.be.greaterThan(0);
    expect(audit.body.data.controls.redactionEnabled).to.equal(true);
    expect(audit.body.data.privacy.containsPromptOrNoteContent).to.equal(false);
    expect(JSON.stringify(audit.body.data)).to.not.include('SecretProjectAlpha');
    expect(JSON.stringify(audit.body.data)).to.not.include('alice@example.com');
    expect(JSON.stringify(audit.body.data)).to.not.include('4111');

    const anonymous = await request(app).get('/api/admin/ai/audit');
    expect(anonymous.status).to.equal(401);
  });
});
