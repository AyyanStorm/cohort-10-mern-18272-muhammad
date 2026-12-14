import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import { db } from '../../src/config/db.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function countJobsFor(userId) {
  const [{ total }] = await db('jobs').where({ user_id: userId }).count({ total: 'id' });
  return Number(total);
}

function createNote(token, body) {
  return request(app).post('/api/notes').set(authHeader(token)).send(body);
}

function updateNote(token, id, body) {
  return request(app).put(`/api/notes/${id}`).set(authHeader(token)).send(body);
}

describe('AI credit controls', function () {
  this.timeout(20000);

  let owner;
  let aiWasEnabled;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    // The test harness forces AI off; these tests opt back in deliberately.
    aiWasEnabled = env.ai.enabled;
    env.ai.enabled = true;
    owner = await createUserAndToken(app);
  });

  afterEach(function () {
    env.ai.enabled = aiWasEnabled;
  });

  it('skips queueing when the sanitised text is unchanged', async function () {
    const created = await createNote(owner.token, {
      title: 'Unchanged',
      content: '<p>Same body text</p>',
    });
    const note = created.body.data.note;
    expect(await countJobsFor(owner.user.id)).to.equal(1);

    const repeat = await updateNote(owner.token, note.id, {
      title: 'Unchanged',
      content: '<p>Same body text</p>',
    });
    expect(repeat.status).to.equal(200);
    expect(await countJobsFor(owner.user.id)).to.equal(1);

    // A script tag that sanitising strips must not look like new content either.
    const noisy = await updateNote(owner.token, note.id, {
      content: '<p>Same body text</p><script>alert(1)</script>',
    });
    expect(noisy.status).to.equal(200);
    expect(await countJobsFor(owner.user.id)).to.equal(1);

    // Moving the note between folders leaves the text fingerprint alone.
    const moved = await updateNote(owner.token, note.id, { folder: 'Archive' });
    expect(moved.status).to.equal(200);
    expect(await countJobsFor(owner.user.id)).to.equal(1);
  });

  it('queues a job when the text hash changes', async function () {
    const created = await createNote(owner.token, {
      title: 'Draft one',
      content: '<p>First body</p>',
    });
    const note = created.body.data.note;

    const changed = await updateNote(owner.token, note.id, { content: '<p>Second body</p>' });
    expect(changed.status).to.equal(200);
    expect(await countJobsFor(owner.user.id)).to.equal(2);

    const latest = await db('jobs').where({ user_id: owner.user.id }).orderBy('id', 'desc').first();
    expect(latest.type).to.equal('ai.tag');
    const payload = typeof latest.payload === 'string' ? JSON.parse(latest.payload) : latest.payload;
    expect(payload.noteId).to.equal(note.id);

    // A title-only edit changes what the model reads, so it costs a job too.
    await updateNote(owner.token, note.id, { title: 'Draft two' });
    expect(await countJobsFor(owner.user.id)).to.equal(3);
  });

  it('blocks the job after the daily cap is reached', async function () {
    const created = await createNote(owner.token, {
      title: 'Capped',
      content: '<p>Starting body</p>',
    });
    const note = created.body.data.note;

    const remaining = env.ai.dailyLimitPerUser - 1;
    if (remaining > 0) {
      await db('jobs').insert(
        Array.from({ length: remaining }, () => ({
          type: 'ai.tag',
          payload: JSON.stringify({ noteId: note.id }),
          status: 'queued',
          attempts: 0,
          user_id: owner.user.id,
        })),
      );
    }
    expect(await countJobsFor(owner.user.id)).to.equal(env.ai.dailyLimitPerUser);

    // This would be job number limit + 1.
    const blocked = await updateNote(owner.token, note.id, { content: '<p>Brand new body</p>' });
    expect(blocked.status).to.equal(200);
    expect(await countJobsFor(owner.user.id)).to.equal(env.ai.dailyLimitPerUser);

    // The note is not left showing a spinner for work that was never queued.
    const row = await db('notes').where({ id: note.id }).first();
    expect(row.ai_status).to.not.equal('pending');
  });

  it('stores a hash on create and refreshes it on update', async function () {
    const created = await createNote(owner.token, { title: 'Fingerprint', content: '<p>Body</p>' });
    const note = created.body.data.note;
    const first = await db('notes').select('content_hash').where({ id: note.id }).first();

    expect(first.content_hash).to.match(/^[a-f0-9]{64}$/);

    await updateNote(owner.token, note.id, { content: '<p>Body changed</p>' });
    const second = await db('notes').select('content_hash').where({ id: note.id }).first();
    expect(second.content_hash).to.match(/^[a-f0-9]{64}$/);
    expect(second.content_hash).to.not.equal(first.content_hash);
  });
});
