import crypto from 'node:crypto';

import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import webhookService, { signPayload } from '../../src/services/webhookService.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('Public API keys and webhooks (P5.5)', function () {
  this.timeout(40000);

  let owner;
  let outsider;
  let apiKey;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app, { name: 'API User' });
    outsider = await createUserAndToken(app, { name: 'Outsider' });
    const created = await request(app)
      .post('/api/developer/api-keys')
      .set(authHeader(owner.token))
      .send({ name: 'Automation key', scopes: ['profile:read', 'notes:read', 'notes:write', 'tasks:read', 'tasks:write'] });
    expect(created.status).to.equal(201);
    apiKey = created.body.data;
  });

  it('hashes API keys, shows the secret once, rotates and revokes them', async function () {
    expect(apiKey.key).to.match(/^msk_[a-f0-9]+$/);
    const row = await db('api_keys').where({ id: apiKey.apiKey.id }).first();
    expect(row.key_hash).to.equal(crypto.createHash('sha256').update(apiKey.key).digest('hex'));
    expect(row.key_hash).not.to.equal(apiKey.key);

    const list = await request(app).get('/api/developer/api-keys').set(authHeader(owner.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.apiKeys[0].key).to.equal(undefined);
    expect(list.body.data.apiKeys[0].prefix).to.equal(apiKey.apiKey.prefix);

    const outsiderRevoke = await request(app)
      .delete(`/api/developer/api-keys/${apiKey.apiKey.id}`)
      .set(authHeader(outsider.token));
    expect(outsiderRevoke.status).to.equal(404);

    const rotated = await request(app)
      .post(`/api/developer/api-keys/${apiKey.apiKey.id}/rotate`)
      .set(authHeader(owner.token));
    expect(rotated.status).to.equal(200);
    expect(rotated.body.data.key).to.not.equal(apiKey.key);

    const oldKey = await request(app).get('/api/v1/notes').set('X-API-Key', apiKey.key);
    expect(oldKey.status).to.equal(401);
    const newKey = await request(app).get('/api/v1/notes').set('X-API-Key', rotated.body.data.key);
    expect(newKey.status).to.equal(200);

    const revoked = await request(app)
      .delete(`/api/developer/api-keys/${rotated.body.data.apiKey.id}`)
      .set(authHeader(owner.token));
    expect(revoked.status).to.equal(200);
    const afterRevoke = await request(app).get('/api/v1/notes').set('X-API-Key', rotated.body.data.key);
    expect(afterRevoke.status).to.equal(401);
  });

  it('enforces scopes, authentication and per-user isolation on v1 endpoints', async function () {
    const noKey = await request(app).get('/api/v1/notes');
    expect(noKey.status).to.equal(401);
    expect(noKey.body.error.code).to.equal('API_KEY_REQUIRED');

    const info = await request(app).get('/api/v1');
    expect(info.status).to.equal(200);
    expect(info.body.data.version).to.equal('v1');

    const limited = await request(app)
      .post('/api/developer/api-keys')
      .set(authHeader(owner.token))
      .send({ name: 'Read only', scopes: ['notes:read'] });
    const readKey = limited.body.data.key;
    const forbidden = await request(app).post('/api/v1/notes').set('X-API-Key', readKey).send({ title: 'Nope', content: '<p>x</p>' });
    expect(forbidden.status).to.equal(403);
    expect(forbidden.body.error.code).to.equal('API_KEY_SCOPE_FORBIDDEN');

    const createdNote = await request(app)
      .post('/api/v1/notes')
      .set('Authorization', `Bearer ${apiKey.key}`)
      .send({ title: 'API note', content: '<p>Created via public API</p>' });
    expect(createdNote.status).to.equal(201);
    const note = createdNote.body.data.note;

    const listed = await request(app).get('/api/v1/notes').set('X-API-Key', readKey);
    expect(listed.status).to.equal(200);
    expect(listed.body.data.notes.map((n) => n.id)).to.include(note.id);

    const updated = await request(app)
      .put(`/api/v1/notes/${note.id}`)
      .set('X-API-Key', apiKey.key)
      .send({ title: 'API note edited' });
    expect(updated.status).to.equal(200);
    expect(updated.body.data.note.title).to.equal('API note edited');

    const outsiderNote = await request(app)
      .post('/api/v1/notes')
      .set('X-API-Key', apiKey.key)
      .send({ title: 'Second note', content: '<p>Private</p>' });
    expect(outsiderNote.status).to.equal(201);
    const outsiderKey = await request(app)
      .post('/api/developer/api-keys')
      .set(authHeader(outsider.token))
      .send({ name: 'Other', scopes: ['notes:read'] });
    const denied = await request(app)
      .get(`/api/v1/notes/${note.id}`)
      .set('X-API-Key', outsiderKey.body.data.key);
    expect(denied.status).to.be.oneOf([403, 404]);

    const task = await request(app)
      .post('/api/v1/tasks')
      .set('X-API-Key', apiKey.key)
      .send({ title: 'API task' });
    expect(task.status).to.equal(201);
    const tasks = await request(app).get('/api/v1/tasks').set('X-API-Key', apiKey.key);
    expect(tasks.status).to.equal(200);
    expect(tasks.body.data.tasks.map((t) => t.id)).to.include(task.body.data.task.id);
  });

  it('creates signed webhook subscriptions, rejects private URLs and records deliveries', async function () {
    const privateUrl = await request(app)
      .post('/api/developer/webhooks')
      .set(authHeader(owner.token))
      .send({ url: 'http://127.0.0.1:9000/hook', events: ['note.created'] });
    expect(privateUrl.status).to.equal(400);
    expect(privateUrl.body.error.code).to.equal('WEBHOOK_URL_PRIVATE');

    const created = await request(app)
      .post('/api/developer/webhooks')
      .set(authHeader(owner.token))
      .send({ url: 'https://example.com/hooks/memospace', events: ['note.created', 'note.updated'], description: 'CI hook' });
    expect(created.status).to.equal(201);
    const subscription = created.body.data.subscription;
    expect(subscription.secret).to.match(/^whsec_/);

    const list = await request(app).get('/api/developer/webhooks').set(authHeader(owner.token));
    expect(list.body.data.subscriptions[0].secret).to.equal(undefined);

    const signature = signPayload(subscription.secret, '{"ok":true}', 1700000000);
    const expected = crypto.createHmac('sha256', subscription.secret).update('1700000000.{"ok":true}').digest('hex');
    expect(signature).to.equal(`t=1700000000,v1=${expected}`);

    const originalFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, options) => {
      calls.push({ url, options });
      return { ok: true, status: 204 };
    };
    try {
      const queued = await webhookService.dispatch(owner.user.id, 'note.created', { note: { id: 1, title: 'Hello' } });
      expect(queued.queued).to.equal(1);
      expect(calls).to.have.length(1);
      expect(calls[0].url).to.equal('https://example.com/hooks/memospace');
      expect(calls[0].options.headers['X-MemoSpace-Event']).to.equal('note.created');
      expect(calls[0].options.headers['X-MemoSpace-Signature']).to.match(/^t=\d+,v1=[a-f0-9]{64}$/);

      const deliveries = await request(app)
        .get(`/api/developer/webhooks/${subscription.id}/deliveries`)
        .set(authHeader(owner.token));
      expect(deliveries.status).to.equal(200);
      expect(deliveries.body.data.deliveries[0]).to.include({ event: 'note.created', status: 'success', attempts: 1, statusCode: 204 });
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('records failed deliveries and retries them', async function () {
    const created = await request(app)
      .post('/api/developer/webhooks')
      .set(authHeader(owner.token))
      .send({ url: 'https://example.com/hooks/fail', events: ['note.deleted'] });
    const subscription = created.body.data.subscription;
    const originalFetch = global.fetch;
    let fail = true;
    global.fetch = async () => {
      if (fail) return { ok: false, status: 500 };
      return { ok: true, status: 200 };
    };
    try {
      await webhookService.dispatch(owner.user.id, 'note.deleted', { id: 42 });
      let delivery = await db('webhook_deliveries').where({ subscription_id: subscription.id }).first();
      expect(delivery.status).to.equal('failed');
      expect(delivery.attempts).to.equal(1);
      fail = false;
      const retried = await webhookService.attempt(delivery.id);
      expect(retried.status).to.equal('success');
      delivery = await db('webhook_deliveries').where({ id: delivery.id }).first();
      expect(delivery.attempts).to.equal(2);
      expect(delivery.status_code ?? delivery.last_status_code).to.equal(200);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
