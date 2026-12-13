import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('notes AI endpoints', function () {
  let owner;
  let stranger;
  let noteId;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app);
    stranger = await createUserAndToken(app);

    const created = await request(app)
      .post('/api/notes')
      .set(authHeader(owner.token))
      .send({ title: 'AI note', content: '<p>Enough text for a suggestion to make sense here.</p>' });

    noteId = created.body.data.note.id;
  });

  it('returns aiSuggestions on GET /api/notes/:id', async function () {
    const response = await request(app).get(`/api/notes/${noteId}`).set(authHeader(owner.token));

    expect(response.status).to.equal(200);
    expect(response.body.data.note.aiSuggestions).to.deep.equal({
      title: '',
      tags: [],
      folder: '',
      status: 'disabled',
    });
  });

  it('refuses accept from a different user with 403', async function () {
    const response = await request(app)
      .post(`/api/notes/${noteId}/ai/accept`)
      .set(authHeader(stranger.token))
      .send({ tags: ['stolen'] });

    expect(response.status).to.equal(403);
    expect(response.body.error.code).to.equal('NOTE_FORBIDDEN');
  });

  it('refuses dismiss from a different user with 403', async function () {
    const response = await request(app)
      .post(`/api/notes/${noteId}/ai/dismiss`)
      .set(authHeader(stranger.token));

    expect(response.status).to.equal(403);
  });

  it('refuses refresh from a different user with 403', async function () {
    const response = await request(app)
      .post(`/api/notes/${noteId}/ai/refresh`)
      .set(authHeader(stranger.token));

    expect(response.status).to.equal(403);
    expect(response.body.error.code).to.equal('NOTE_FORBIDDEN');
  });

  it('lets the owner refresh suggestions, reporting whether a job was queued', async function () {
    // AI_ENABLED is false in the test environment, so nothing is queued — the
    // endpoint must still answer 200 and say so instead of failing silently.
    const response = await request(app)
      .post(`/api/notes/${noteId}/ai/refresh`)
      .set(authHeader(owner.token));

    expect(response.status).to.equal(200);
    expect(response.body.data.queued).to.equal(false);
    expect(response.body.data.note.aiSuggestions.status).to.equal('disabled');
  });

  it('accepts suggestions for the owner', async function () {
    await db('notes').where({ id: noteId }).update({
      ai_status: 'done',
      ai_title: 'Better title',
      ai_tags: JSON.stringify(['planning', 'work']),
      ai_folder_suggestion: 'Projects',
    });

    const response = await request(app)
      .post(`/api/notes/${noteId}/ai/accept`)
      .set(authHeader(owner.token))
      .send({ tags: ['planning'] });

    expect(response.status).to.equal(200);
    const note = response.body.data.note;
    expect(note.aiSuggestions.tags).to.deep.equal(['planning', 'work']);

    const rows = await db('note_tags')
      .join('tags', 'tags.id', 'note_tags.tag_id')
      .select('tags.name')
      .where('note_tags.note_id', noteId);
    expect(rows.map((row) => row.name)).to.deep.equal(['planning']);
  });

  it('dismisses suggestions for the owner', async function () {
    await db('notes').where({ id: noteId }).update({
      ai_status: 'done',
      ai_title: 'Temporary',
      ai_tags: JSON.stringify(['temp']),
    });

    const response = await request(app)
      .post(`/api/notes/${noteId}/ai/dismiss`)
      .set(authHeader(owner.token));

    expect(response.status).to.equal(200);
    expect(response.body.data.note.aiSuggestions.status).to.equal('disabled');
    expect(response.body.data.note.aiSuggestions.tags).to.deep.equal([]);
  });

  it('updates the AI preference through PATCH /api/users/me', async function () {
    const off = await request(app)
      .patch('/api/users/me')
      .set(authHeader(owner.token))
      .send({ aiSuggestionsEnabled: false });

    expect(off.status).to.equal(200);
    expect(off.body.data.user.aiSuggestionsEnabled).to.equal(false);

    const me = await request(app).get('/api/users/me').set(authHeader(owner.token));
    expect(me.body.data.user.aiSuggestionsEnabled).to.equal(false);
  });
});
