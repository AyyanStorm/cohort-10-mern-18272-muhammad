import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import automationService from '../../src/services/automationService.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function waitFor(check, timeoutMs = 3000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    // eslint-disable-next-line no-await-in-loop
    const result = await check();
    if (result) return result;
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  return null;
}

describe('Automation rules and inbound capture (P5.6)', function () {
  this.timeout(40000);

  let owner;
  let outsider;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app, { name: 'Automation User' });
    outsider = await createUserAndToken(app, { name: 'Outsider' });
  });

  it('creates, validates and protects automation rules', async function () {
    const invalid = await request(app)
      .post('/api/automation/rules')
      .set(authHeader(owner.token))
      .send({ name: 'Bad', triggerType: 'note.created', actions: [{ type: 'drop_tables', params: {} }] });
    expect(invalid.status).to.equal(400);

    const created = await request(app)
      .post('/api/automation/rules')
      .set(authHeader(owner.token))
      .send({
        name: 'Tag urgent notes',
        triggerType: 'note.created',
        conditions: { titleContains: 'urgent' },
        actions: [{ type: 'add_tag', params: { name: 'Urgent' } }],
      });
    expect(created.status).to.equal(201);
    const rule = created.body.data.rule;
    expect(rule.enabled).to.equal(true);

    const listed = await request(app).get('/api/automation/rules').set(authHeader(owner.token));
    expect(listed.body.data.rules).to.have.length(1);

    const denied = await request(app)
      .patch(`/api/automation/rules/${rule.id}`)
      .set(authHeader(outsider.token))
      .send({ enabled: false });
    expect(denied.status).to.equal(404);

    const toggled = await request(app)
      .patch(`/api/automation/rules/${rule.id}`)
      .set(authHeader(owner.token))
      .send({ enabled: false });
    expect(toggled.status).to.equal(200);
    expect(toggled.body.data.rule.enabled).to.equal(false);

    const removed = await request(app).delete(`/api/automation/rules/${rule.id}`).set(authHeader(owner.token));
    expect(removed.status).to.equal(200);
  });

  it('runs if-then note rules when matching notes are created and logs results', async function () {
    const createdRule = await request(app)
      .post('/api/automation/rules')
      .set(authHeader(owner.token))
      .send({
        name: 'Urgent follow-up',
        triggerType: 'note.created',
        conditions: { titleContains: 'urgent' },
        actions: [
          { type: 'add_tag', params: { name: 'Urgent' } },
          { type: 'create_task', params: { title: 'Follow up: {{note.title}}', priority: 'high', dueInDays: 2 } },
        ],
      });
    expect(createdRule.status).to.equal(201);

    const matched = await request(app)
      .post('/api/notes')
      .set(authHeader(owner.token))
      .send({ title: 'URGENT: client deadline', content: '<p>Ship it</p>' });
    expect(matched.status).to.equal(201);
    const matchedId = matched.body.data.note.id;

    const task = await waitFor(async () => db('tasks').where({ user_id: owner.user.id, title: 'Follow up: URGENT: client deadline' }).first());
    expect(task).to.be.ok;
    expect(task.priority).to.equal('high');

    const tagLink = await waitFor(async () => {
      const row = await db('note_tags as nt')
        .join('tags as t', 't.id', 'nt.tag_id')
        .where({ 'nt.note_id': matchedId, 't.name': 'Urgent', 't.user_id': owner.user.id })
        .select('nt.tag_id')
        .first();
      return row;
    });
    expect(tagLink).to.be.ok;

    const runs = await waitFor(async () => {
      const rows = await db('automation_runs').where({ user_id: owner.user.id, rule_id: createdRule.body.data.rule.id });
      return rows.length > 0 ? rows : null;
    });
    expect(runs[0].status).to.equal('success');

    const unmatched = await request(app)
      .post('/api/notes')
      .set(authHeader(owner.token))
      .send({ title: 'Quiet note', content: '<p>Nothing to do</p>' });
    expect(unmatched.status).to.equal(201);
    await new Promise((resolve) => setTimeout(resolve, 250));
    const tasks = await db('tasks').where({ user_id: owner.user.id });
    expect(tasks).to.have.length(1);
  });

  it('handles note.updated actions without infinite trigger loops', async function () {
    const rule = await request(app)
      .post('/api/automation/rules')
      .set(authHeader(owner.token))
      .send({
        name: 'Favourite edits',
        triggerType: 'note.updated',
        actions: [{ type: 'set_favorite', params: { value: true } }],
      });
    expect(rule.status).to.equal(201);

    const created = await request(app)
      .post('/api/notes')
      .set(authHeader(owner.token))
      .send({ title: 'Draft', content: '<p>Initial</p>' });
    const noteId = created.body.data.note.id;
    const updated = await request(app)
      .put(`/api/notes/${noteId}`)
      .set(authHeader(owner.token))
      .send({ title: 'Edited draft' });
    expect(updated.status).to.equal(200);

    const favorite = await waitFor(async () => {
      const row = await db('notes').where({ id: noteId }).first();
      return row?.is_favorite ? row : null;
    });
    expect(favorite).to.be.ok;
    await new Promise((resolve) => setTimeout(resolve, 200));
    const runs = await db('automation_runs').where({ rule_id: rule.body.data.rule.id });
    expect(runs).to.have.length(1);
  });

  it('runs due scheduled rules and advances next_run_at', async function () {
    const rule = await request(app)
      .post('/api/automation/rules')
      .set(authHeader(owner.token))
      .send({
        name: 'Daily check-in',
        triggerType: 'schedule',
        triggerConfig: { intervalMinutes: 5 },
        actions: [{ type: 'create_note', params: { title: 'Scheduled check-in', content: '<p>Time to plan</p>' } }],
      });
    expect(rule.status).to.equal(201);
    await db('automation_rules').where({ id: rule.body.data.rule.id }).update({ next_run_at: new Date(Date.now() - 60_000) });

    const result = await automationService.runDueScheduledRules();
    expect(result.processed).to.equal(1);
    const note = await db('notes').where({ user_id: owner.user.id, title: 'Scheduled check-in' }).first();
    expect(note).to.be.ok;
    expect(note.workspace_id).to.be.a('number');
    const fresh = await db('automation_rules').where({ id: rule.body.data.rule.id }).first();
    expect(new Date(fresh.next_run_at).getTime()).to.be.greaterThan(Date.now());
    expect(fresh.run_count).to.equal(1);
  });

  it('captures shared email and link payloads via hashed inbound tokens', async function () {
    const createdToken = await request(app)
      .post('/api/automation/inbound-tokens')
      .set(authHeader(owner.token))
      .send({ label: 'Forwarding address' });
    expect(createdToken.status).to.equal(201);
    const rawToken = createdToken.body.data.token;
    expect(rawToken).to.match(/^inb_/);
    const row = await db('inbound_tokens').where({ id: createdToken.body.data.inboundToken.id }).first();
    expect(row.token_hash).not.to.equal(rawToken);

    const email = await request(app)
      .post(`/api/inbound/email/${rawToken}`)
      .send({ from: 'sender@example.com', subject: 'Email to memo', text: 'Remember this from email' });
    expect(email.status).to.equal(201);
    expect(email.body.data.note.title).to.equal('Email to memo');
    expect(email.body.data.note.content).to.include('Remember this from email');

    const listed = await request(app).get('/api/notes').set(authHeader(owner.token));
    expect(listed.body.data.notes.map((n) => n.id)).to.include(email.body.data.note.id);

    const share = await request(app)
      .post(`/api/inbound/share/${rawToken}`)
      .send({ url: 'https://example.com/article', title: 'Interesting article', text: 'Worth reading' });
    expect(share.status).to.equal(201);
    expect(share.body.data.note.content).to.include('https://example.com/article');

    const wrong = await request(app).post('/api/inbound/email/inb_wrong').send({ subject: 'No', text: 'x' });
    expect(wrong.status).to.equal(404);

    await request(app)
      .delete(`/api/automation/inbound-tokens/${createdToken.body.data.inboundToken.id}`)
      .set(authHeader(owner.token));
    const revoked = await request(app).post(`/api/inbound/email/${rawToken}`).send({ subject: 'After revoke', text: 'x' });
    expect(revoked.status).to.equal(404);
  });
});
