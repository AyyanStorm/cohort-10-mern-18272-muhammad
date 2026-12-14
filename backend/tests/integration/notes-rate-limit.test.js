import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import { writeLimiter } from '../../src/middlewares/rateLimit.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

const LIMIT = env.noteWriteRateLimit;

function createNote(token, index) {
  return request(app)
    .post('/api/notes')
    .set(authHeader(token))
    .send({ title: `Note ${index}`, content: '<p>body</p>' });
}

async function fillBudget(token) {
  for (let index = 0; index < LIMIT; index += 1) {
    const response = await createNote(token, index);
    expect(response.status).to.equal(201);
  }
}

describe('note write rate limit', function () {
  this.timeout(60000);

  let owner;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    // user ids restart at 1 after every truncate, so the limiter's in-memory
    // buckets must be cleared or a later suite would inherit this user's budget.
    writeLimiter.resetKey?.('user:1');
    writeLimiter.store?.resetAll?.();
    owner = await createUserAndToken(app);
  });

  afterEach(function () {
    writeLimiter.store?.resetAll?.();
  });

  it('accepts the limit and rejects the next write with a 429', async function () {
    expect(LIMIT).to.equal(60);
    await fillBudget(owner.token);

    const blocked = await createNote(owner.token, LIMIT);

    expect(blocked.status).to.equal(429);
    expect(blocked.body).to.deep.equal({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many changes in a minute, please slow down',
      },
    });
  });

  it('measures the budget per user, not per connection', async function () {
    const other = await createUserAndToken(app);
    await fillBudget(owner.token);

    expect((await createNote(owner.token, 99)).status).to.equal(429);

    // Same IP, different account: its own budget is untouched.
    const otherWrite = await createNote(other.token, 1);
    expect(otherWrite.status).to.equal(201);
  });

  it('applies to every write route, including the ai actions', async function () {
    const note = await createNote(owner.token, 0);
    const noteId = note.body.data.note.id;

    // One write spent above; spend the rest through updates.
    for (let index = 1; index < LIMIT; index += 1) {
      const response = await request(app)
        .put(`/api/notes/${noteId}`)
        .set(authHeader(owner.token))
        .send({ content: `<p>body ${index}</p>` });
      expect(response.status).to.equal(200);
    }

    const update = await request(app)
      .put(`/api/notes/${noteId}`)
      .set(authHeader(owner.token))
      .send({ content: '<p>one too many</p>' });
    expect(update.status).to.equal(429);

    const aiRefresh = await request(app)
      .post(`/api/notes/${noteId}/ai/refresh`)
      .set(authHeader(owner.token));
    expect(aiRefresh.status).to.equal(429);

    const remove = await request(app)
      .delete(`/api/notes/${noteId}`)
      .set(authHeader(owner.token));
    expect(remove.status).to.equal(429);
  });

  it('never limits reads', async function () {
    const note = await createNote(owner.token, 0);
    const noteId = note.body.data.note.id;

    for (let index = 0; index < LIMIT + 20; index += 1) {
      const list = await request(app).get('/api/notes').set(authHeader(owner.token));
      expect(list.status).to.equal(200);
    }

    const single = await request(app).get(`/api/notes/${noteId}`).set(authHeader(owner.token));
    expect(single.status).to.equal(200);

    const exported = await request(app)
      .get('/api/notes/export')
      .set(authHeader(owner.token));
    expect(exported.status).to.equal(200);
  });
});
