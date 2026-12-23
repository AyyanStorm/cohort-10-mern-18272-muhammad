import { expect } from 'chai';
import sinon from 'sinon';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import { db } from '../../src/config/db.js';
import llmClient from '../../src/services/llmClient.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('AI writing assistant (P4.2)', function () {
  this.timeout(30000);

  let owner;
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
  });

  afterEach(function () {
    env.ai.enabled = originalEnabled;
    env.ai.providerApiKey = originalKey;
    sinon.restore();
  });

  it('returns a grammar suggestion without changing the note', async function () {
    const created = await request(app)
      .post('/api/notes')
      .set(authHeader(owner.token))
      .send({ title: 'Draft', content: '<p>teh team recieve notes</p>' });
    const noteId = created.body.data.note.id;

    const response = await request(app)
      .post('/api/ai/writing')
      .set(authHeader(owner.token))
      .send({ action: 'grammar', text: 'teh team recieve notes  , and they should share them' });

    expect(response.status).to.equal(200);
    expect(response.body.data.suggestion).to.equal('The team receive notes, and they should share them.');
    expect(response.body.data.action).to.equal('grammar');
    expect(response.body.data.meta.provider).to.equal('local');
    expect(response.body.data.meta.cached).to.equal(false);
    expect(response.body.data.notice).to.include('suggestion');

    const stored = await db('notes').where({ id: noteId }).first();
    expect(stored.content).to.include('teh team recieve notes');

    const usage = await request(app).get('/api/ai/usage').set(authHeader(owner.token));
    expect(usage.body.data.usage[0].feature).to.equal('writing');
    expect(usage.body.data.usage[0].status).to.equal('ok');
  });

  it('supports tone rewriting and Spanish phrasebook translation locally', async function () {
    const formal = await request(app)
      .post('/api/ai/writing')
      .set(authHeader(owner.token))
      .send({ action: 'rewrite', tone: 'formal', text: "we can't ship it today, it's too risky" });
    expect(formal.status).to.equal(200);
    expect(formal.body.data.suggestion).to.include('cannot');
    expect(formal.body.data.suggestion).to.include('it is');

    const translate = await request(app)
      .post('/api/ai/writing')
      .set(authHeader(owner.token))
      .send({ action: 'translate', language: 'spanish', text: 'hello team, thank you for the update' });
    expect(translate.status).to.equal(200);
    expect(translate.body.data.suggestion).to.include('hola');
    expect(translate.body.data.suggestion).to.include('gracias');
  });

  it('returns a clear provider-required error for unsupported local translation', async function () {
    const response = await request(app)
      .post('/api/ai/writing')
      .set(authHeader(owner.token))
      .send({ action: 'translate', language: 'japanese', text: 'Good morning team' });
    expect(response.status).to.equal(503);
    expect(response.body.error.code).to.equal('AI_PROVIDER_REQUIRED');

    const row = await db('ai_usage').where({ user_id: owner.user.id }).first();
    expect(row.status).to.equal('error');
    const status = await request(app).get('/api/ai/status').set(authHeader(owner.token));
    expect(status.body.data.usedToday).to.equal(0);
  });

  it('generates a note draft preview without persisting anything', async function () {
    const before = await db('notes').where({ user_id: owner.user.id }).count({ total: 'id' });
    const response = await request(app)
      .post('/api/ai/notes/generate')
      .set(authHeader(owner.token))
      .send({ prompt: 'Plan a launch checklist for the notes app <script>alert(1)</script>' });

    expect(response.status).to.equal(200);
    expect(response.body.data.draft.title).to.be.a('string').and.not.equal('');
    expect(response.body.data.draft.content).to.include('<h2>');
    expect(response.body.data.draft.content).to.not.include('<script');
    expect(response.body.data.notice).to.include('Nothing has been saved');
    const after = await db('notes').where({ user_id: owner.user.id }).count({ total: 'id' });
    expect(Number(after[0].total)).to.equal(Number(before[0].total));
  });

  it('validates input and rejects anonymous requests', async function () {
    const anonymous = await request(app).post('/api/ai/writing').send({ action: 'grammar', text: 'hello' });
    expect(anonymous.status).to.equal(401);

    const tooLong = await request(app)
      .post('/api/ai/writing')
      .set(authHeader(owner.token))
      .send({ action: 'summarize', text: 'a'.repeat(20001) });
    expect(tooLong.status).to.equal(400);

    const badAction = await request(app)
      .post('/api/ai/writing')
      .set(authHeader(owner.token))
      .send({ action: 'delete-everything', text: 'hello' });
    expect(badAction.status).to.equal(400);

    const emptyDraft = await request(app)
      .post('/api/ai/notes/generate')
      .set(authHeader(owner.token))
      .send({ prompt: '' });
    expect(emptyDraft.status).to.equal(400);
  });

  it('uses the remote provider with redacted prompts when a key is configured', async function () {
    env.ai.providerApiKey = 'test-key-not-real';
    const chatStub = sinon.stub(llmClient, 'chat').resolves('  Improved text from provider  ');
    const response = await request(app)
      .post('/api/ai/writing')
      .set(authHeader(owner.token))
      .send({ action: 'rewrite', text: 'Contact ali@example.com or +92 300 1234567 about the plan' });

    expect(response.status).to.equal(200);
    expect(response.body.data.suggestion).to.equal('Improved text from provider');
    expect(response.body.data.meta.provider).to.equal('openai-compatible');
    expect(response.body.data.meta.local).to.equal(false);
    expect(chatStub.calledOnce).to.equal(true);
    const args = chatStub.firstCall.args[0];
    expect(args.jsonMode).to.equal(false);
    const userMessage = args.messages.find((message) => message.role === 'user').content;
    expect(userMessage).to.include('[redacted-email]');
    expect(userMessage).to.include('[redacted-number]');
    expect(userMessage).to.not.include('ali@example.com');
    expect(userMessage).to.not.include('1234567');
  });
});
