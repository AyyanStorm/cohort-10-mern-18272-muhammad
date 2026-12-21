import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import { db } from '../../src/config/db.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function createNote(token, body) {
  return request(app).post('/api/notes').set(authHeader(token)).send(body);
}

describe('AI knowledge retrieval (P4.3)', function () {
  this.timeout(40000);

  let owner;
  let other;
  let atlas;
  let duplicate;
  let locked;
  let originalEnabled;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    originalEnabled = env.ai.enabled;
    env.ai.enabled = true;
    owner = await createUserAndToken(app);
    other = await createUserAndToken(app);

    atlas = (
      await createNote(owner.token, {
        title: 'Project Atlas launch plan',
        content:
          '<p>The Project Atlas budget is 45000 dollars for the first release. The launch timeline ends in March and the design team owns onboarding.</p>',
      })
    ).body.data.note;
    duplicate = (
      await createNote(owner.token, {
        title: 'Project Atlas launch plan copy',
        content:
          '<p>The Project Atlas budget is 45000 dollars for the first release. The launch timeline ends in March and the design team owns onboarding.</p>',
      })
    ).body.data.note;
    await createNote(owner.token, {
      title: 'Garden watering schedule',
      content: '<p>Tomatoes need watering every morning in summer and the roses need pruning in winter.</p>',
    });
    locked = (
      await createNote(owner.token, {
        title: 'Locked secret plans',
        content: '<p>lockphrase confidential passphrase inside a locked note about Project Atlas.</p>',
      })
    ).body.data.note;
    await db('notes').where({ id: locked.id }).update({ lock_password_hash: 'hashed-lock' });
    await createNote(other.token, {
      title: 'Other user Atlas notes',
      content: '<p>zebra confidential Project Atlas budget is 99999 dollars and must never leak into another user results.</p>',
    });
  });

  afterEach(function () {
    env.ai.enabled = originalEnabled;
  });

  it('answers from owned notes with citations and never leaks another user or locked note', async function () {
    const response = await request(app)
      .post('/api/ai/ask')
      .set(authHeader(owner.token))
      .send({ question: 'What is the Project Atlas budget?' });

    expect(response.status).to.equal(200);
    expect(response.body.data.answer).to.include('45000');
    expect(response.body.data.answer).to.not.include('99999');
    expect(response.body.data.answer).to.not.include('lockphrase');
    expect(response.body.data.citations).to.be.an('array').and.not.empty;
    const noteIds = response.body.data.citations.map((citation) => citation.noteId);
    expect(noteIds).to.include(atlas.id);
    expect(noteIds).to.not.include(locked.id);
    expect(noteIds.every((id) => [atlas.id, duplicate.id].includes(id) || id > 0)).to.equal(true);
    const fromOther = await db('notes').where({ user_id: other.user.id }).first();
    expect(noteIds).to.not.include(fromOther.id);
    expect(response.body.data.meta.feature).to.equal('ask_notes');

    const usage = await db('ai_usage').where({ user_id: owner.user.id, feature: 'ask_notes' }).first();
    expect(usage.status).to.equal('ok');
  });

  it('returns a no-match answer without citations for unrelated questions', async function () {
    const response = await request(app)
      .post('/api/ai/ask')
      .set(authHeader(owner.token))
      .send({ question: 'What is the recipe for chocolate cake with strawberries?' });
    expect(response.status).to.equal(200);
    expect(response.body.data.answer).to.match(/couldn't find/i);
    expect(response.body.data.citations).to.deep.equal([]);
  });

  it('runs hybrid semantic search over owned notes only and skips locked notes', async function () {
    const response = await request(app)
      .get('/api/ai/search')
      .query({ q: 'Project Atlas budget launch March' })
      .set(authHeader(owner.token));
    expect(response.status).to.equal(200);
    expect(response.body.data.results.length).to.be.greaterThan(0);
    const ids = response.body.data.results.map((item) => item.noteId);
    expect(ids).to.include(atlas.id);
    const fromOther = await db('notes').where({ user_id: other.user.id }).first();
    expect(ids).to.not.include(fromOther.id);
    expect(ids).to.not.include(locked.id);
    expect(response.body.data.results[0].snippet.toLowerCase()).to.include('atlas');

    const lockedSearch = await request(app)
      .get('/api/ai/search')
      .query({ q: 'lockphrase confidential passphrase' })
      .set(authHeader(owner.token));
    expect(lockedSearch.status).to.equal(200);
    expect(lockedSearch.body.data.results.map((item) => item.noteId)).to.not.include(locked.id);
  });

  it('suggests related notes and duplicate pairs from owned notes only', async function () {
    const related = await request(app)
      .get(`/api/ai/notes/${atlas.id}/related`)
      .set(authHeader(owner.token));
    expect(related.status).to.equal(200);
    expect(related.body.data.related.length).to.be.greaterThan(0);
    expect(related.body.data.related[0].noteId).to.equal(duplicate.id);
    expect(related.body.data.related.every((item) => item.noteId !== atlas.id)).to.equal(true);

    const duplicates = await request(app)
      .get('/api/ai/duplicates')
      .set(authHeader(owner.token));
    expect(duplicates.status).to.equal(200);
    expect(duplicates.body.data.pairs.length).to.be.greaterThan(0);
    const pair = duplicates.body.data.pairs[0];
    expect([pair.first.id, pair.second.id].sort((a, b) => a - b)).to.deep.equal(
      [atlas.id, duplicate.id].sort((a, b) => a - b),
    );
    expect(duplicates.body.data.scanned).to.equal(3);
  });

  it('suggests organising tags and a folder from the note text', async function () {
    const response = await request(app)
      .get(`/api/ai/notes/${atlas.id}/organize-suggestions`)
      .set(authHeader(owner.token));
    expect(response.status).to.equal(200);
    expect(response.body.data.tags).to.be.an('array').and.not.empty;
    expect(response.body.data.keywords).to.be.an('array').and.include('atlas');
    expect(response.body.data.noteId).to.equal(atlas.id);
  });

  it('enforces note ownership and locked-note protection', async function () {
    const foreignRelated = await request(app)
      .get(`/api/ai/notes/${atlas.id}/related`)
      .set(authHeader(other.token));
    expect(foreignRelated.status).to.equal(404);

    const foreignOrganize = await request(app)
      .get(`/api/ai/notes/${atlas.id}/organize-suggestions`)
      .set(authHeader(other.token));
    expect(foreignOrganize.status).to.equal(404);

    const lockedRelated = await request(app)
      .get(`/api/ai/notes/${locked.id}/related`)
      .set(authHeader(owner.token));
    expect(lockedRelated.status).to.equal(403);
    expect(lockedRelated.body.error.code).to.equal('NOTE_LOCKED');

    const foreignAsk = await request(app)
      .post('/api/ai/ask')
      .set(authHeader(other.token))
      .send({ question: 'What is the Project Atlas budget?' });
    expect(foreignAsk.status).to.equal(200);
    expect(foreignAsk.body.data.answer).to.include('99999');
    expect(foreignAsk.body.data.answer).to.not.include('45000');
  });

  it('validates questions and search input', async function () {
    const emptyQuestion = await request(app)
      .post('/api/ai/ask')
      .set(authHeader(owner.token))
      .send({ question: '' });
    expect(emptyQuestion.status).to.equal(400);

    const shortSearch = await request(app)
      .get('/api/ai/search')
      .query({ q: 'a' })
      .set(authHeader(owner.token));
    expect(shortSearch.status).to.equal(400);

    const anonymous = await request(app).get('/api/ai/duplicates');
    expect(anonymous.status).to.equal(401);
  });
});
