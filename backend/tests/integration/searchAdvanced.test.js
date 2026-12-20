import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import db, { migrateLatest, truncateAll } from '../helpers/db.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';

async function createNote(token, body) {
  const response = await request(app).post('/api/notes').set(authHeader(token)).send(body);
  expect(response.status).to.equal(201);
  return response.body.data.note;
}

async function attachTag(token, noteId, name, color) {
  const response = await request(app)
    .post(`/api/notes/${noteId}/tags`)
    .set(authHeader(token))
    .send({ name, ...(color ? { color } : {}) });
  expect(response.status).to.equal(201);
  return response.body.data.note;
}

async function createTag(token, body) {
  const response = await request(app).post('/api/tags').set(authHeader(token)).send(body);
  expect(response.status).to.equal(201);
  return response.body.data.tag;
}

async function createFolder(token, body) {
  const response = await request(app).post('/api/categories').set(authHeader(token)).send(body);
  expect(response.status).to.equal(201);
  return response.body.data.category;
}

async function search(token, params) {
  return request(app).get('/api/notes').query(params).set(authHeader(token));
}

describe('advanced search, saved searches and history', function () {
  this.timeout(30000);

  let owner;
  let stranger;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app);
    stranger = await createUserAndToken(app);
  });

  it('filters by updated date range and combines it with other filters', async function () {
    const first = await createNote(owner.token, { title: 'Alpha updated', content: '<p>one</p>' });
    const second = await createNote(owner.token, { title: 'Beta updated', content: '<p>two</p>' });
    await db('notes').where({ id: first.id }).update({ updated_at: '2026-12-10 10:00:00' });
    await db('notes').where({ id: second.id }).update({ updated_at: '2026-12-12 10:00:00' });

    const onTenth = await search(owner.token, {
      updatedFrom: '2026-12-10',
      updatedTo: '2026-12-10',
    });
    expect(onTenth.status).to.equal(200);
    expect(onTenth.body.data.notes.map((note) => note.title)).to.deep.equal(['Alpha updated']);

    const fromEleventh = await search(owner.token, { updatedFrom: '2026-12-11' });
    expect(fromEleventh.body.data.notes.map((note) => note.title)).to.deep.equal(['Beta updated']);

    const combined = await search(owner.token, {
      search: 'updated',
      updatedFrom: '2026-12-11',
      updatedTo: '2026-12-12',
    });
    expect(combined.body.data.notes.map((note) => note.title)).to.deep.equal(['Beta updated']);
  });

  it('supports multiple tags with any/all matching and scopes them to the owner', async function () {
    const work = await createTag(owner.token, { name: 'work' });
    const urgent = await createTag(owner.token, { name: 'urgent' });
    const foreign = await createTag(stranger.token, { name: 'foreign' });

    const both = await createNote(owner.token, { title: 'Both tags', content: '<p>x</p>' });
    await attachTag(owner.token, both.id, 'work');
    await attachTag(owner.token, both.id, 'urgent');
    const onlyWork = await createNote(owner.token, { title: 'Only work', content: '<p>y</p>' });
    await attachTag(owner.token, onlyWork.id, 'work');
    const none = await createNote(owner.token, { title: 'No tags', content: '<p>z</p>' });
    expect(none.id).to.be.a('number');

    const any = await search(owner.token, {
      tagIds: `${work.id},${urgent.id}`,
      tagMatch: 'any',
      sort: 'title',
    });
    expect(any.status).to.equal(200);
    expect(any.body.data.notes.map((note) => note.title)).to.deep.equal(['Both tags', 'Only work']);

    const all = await search(owner.token, {
      tagIds: `${work.id},${urgent.id}`,
      tagMatch: 'all',
    });
    expect(all.body.data.notes.map((note) => note.title)).to.deep.equal(['Both tags']);

    const foreignOnly = await search(owner.token, { tagIds: `${foreign.id}` });
    expect(foreignOnly.body.data.notes).to.deep.equal([]);

    const invalid = await search(owner.token, { tagIds: 'abc' });
    expect(invalid.status).to.equal(400);
  });

  it('parses tag, folder, is and date operators server-side', async function () {
    const workFolder = await createFolder(owner.token, { name: 'Work' });
    const personalFolder = await createFolder(owner.token, { name: 'Personal' });
    const urgent = await createTag(owner.token, { name: 'urgent' });

    const workNote = await createNote(owner.token, {
      title: 'Quarterly plan',
      content: '<p>budget review</p>',
      folder: 'Work',
    });
    await db('notes').where({ id: workNote.id }).update({ is_pinned: 1 });
    await attachTag(owner.token, workNote.id, 'urgent');

    const personalNote = await createNote(owner.token, {
      title: 'Quarterly plan',
      content: '<p>home goals</p>',
      folder: 'Personal',
    });
    await createNote(owner.token, { title: 'Weekly plan', content: '<p>standup</p>', folder: 'Work' });

    const byFolder = await search(owner.token, { search: 'Quarterly folder:Work' });
    expect(byFolder.status).to.equal(200);
    expect(byFolder.body.data.notes.map((note) => note.id)).to.deep.equal([workNote.id]);

    const quotedFolder = await search(owner.token, { search: 'plan folder:Personal' });
    expect(quotedFolder.body.data.notes.map((note) => note.id)).to.deep.equal([personalNote.id]);

    const byTag = await search(owner.token, { search: 'tag:urgent' });
    expect(byTag.body.data.notes.map((note) => note.id)).to.deep.equal([workNote.id]);

    const byPinned = await search(owner.token, { search: 'is:pinned Quarterly' });
    expect(byPinned.body.data.notes.map((note) => note.id)).to.deep.equal([workNote.id]);

    const byFavorites = await search(owner.token, { search: 'is:favorite' });
    expect(byFavorites.body.data.notes).to.deep.equal([]);

    const byDate = await search(owner.token, { search: 'created:>=2000-01-01' });
    expect(byDate.body.data.notes.length).to.equal(3);

    const impossibleDate = await search(owner.token, { search: 'created:>=2999-01-01' });
    expect(impossibleDate.body.data.notes).to.deep.equal([]);

    expect(workFolder.id).to.be.a('number');
    expect(personalFolder.id).to.be.a('number');
    expect(urgent.id).to.be.a('number');
  });

  it('falls back to typo-tolerant matches when the exact query has no hits', async function () {
    await createNote(owner.token, {
      title: 'Pagination notes',
      content: '<p>The extraordinary offsite agenda</p>',
    });
    await createNote(owner.token, { title: 'Shopping list', content: '<p>milk and bread</p>' });

    const exact = await search(owner.token, { search: 'pagin' });
    expect(exact.body.data.notes.map((note) => note.title)).to.deep.equal(['Pagination notes']);
    expect(exact.body.data.fuzzy).to.equal(undefined);

    const typoTitle = await search(owner.token, { search: 'paginaton' });
    expect(typoTitle.status).to.equal(200);
    expect(typoTitle.body.data.fuzzy).to.equal(true);
    expect(typoTitle.body.data.notes.map((note) => note.title)).to.deep.equal(['Pagination notes']);

    const typoContent = await search(owner.token, { search: 'extraordnary' });
    expect(typoContent.body.data.fuzzy).to.equal(true);
    expect(typoContent.body.data.notes.map((note) => note.title)).to.deep.equal(['Pagination notes']);

    const miss = await search(owner.token, { search: 'zzzzzzzz' });
    expect(miss.body.data.fuzzy).to.equal(undefined);
    expect(miss.body.data.notes).to.deep.equal([]);
  });

  it('CRUDs saved searches with ownership, duplicate-name and validation checks', async function () {
    const created = await request(app)
      .post('/api/searches')
      .set(authHeader(owner.token))
      .send({
        name: 'Pinned work',
        query: 'tag:work is:pinned',
        filters: { status: 'pinned', tagIds: [1, 2], tagMatch: 'all', updatedFrom: '2026-12-01' },
      });
    expect(created.status).to.equal(201);
    expect(created.body.data.savedSearch).to.include({
      name: 'Pinned work',
      query: 'tag:work is:pinned',
    });
    expect(created.body.data.savedSearch.filters).to.include({
      status: 'pinned',
      tagMatch: 'all',
      updatedFrom: '2026-12-01',
    });
    expect(created.body.data.savedSearch.filters.tagIds).to.deep.equal([1, 2]);

    const duplicate = await request(app)
      .post('/api/searches')
      .set(authHeader(owner.token))
      .send({ name: 'pinned work' });
    expect(duplicate.status).to.equal(409);

    const blank = await request(app)
      .post('/api/searches')
      .set(authHeader(owner.token))
      .send({ name: '   ' });
    expect(blank.status).to.equal(400);

    const listed = await request(app).get('/api/searches').set(authHeader(owner.token));
    expect(listed.status).to.equal(200);
    expect(listed.body.data.savedSearches).to.have.length(1);

    const id = created.body.data.savedSearch.id;
    const updated = await request(app)
      .patch(`/api/searches/${id}`)
      .set(authHeader(owner.token))
      .send({ name: 'Work urgent', query: 'tag:urgent' });
    expect(updated.status).to.equal(200);
    expect(updated.body.data.savedSearch).to.include({ name: 'Work urgent', query: 'tag:urgent' });

    const foreignUpdate = await request(app)
      .patch(`/api/searches/${id}`)
      .set(authHeader(stranger.token))
      .send({ name: 'Hijacked' });
    expect(foreignUpdate.status).to.equal(404);
    const foreignDelete = await request(app)
      .delete(`/api/searches/${id}`)
      .set(authHeader(stranger.token));
    expect(foreignDelete.status).to.equal(404);

    const removed = await request(app)
      .delete(`/api/searches/${id}`)
      .set(authHeader(owner.token));
    expect(removed.status).to.equal(204);
    const after = await request(app).get('/api/searches').set(authHeader(owner.token));
    expect(after.body.data.savedSearches).to.deep.equal([]);
  });

  it('records recent history with dedupe, a 20-entry cap and clear', async function () {
    const first = await request(app)
      .post('/api/searches/history')
      .set(authHeader(owner.token))
      .send({ query: 'roadmap', filters: { categoryId: 1 } });
    expect(first.status).to.equal(201);
    expect(first.body.data.historyItem).to.include({ query: 'roadmap' });

    const repeat = await request(app)
      .post('/api/searches/history')
      .set(authHeader(owner.token))
      .send({ query: 'ROADMAP', filters: { categoryId: 2 } });
    expect(repeat.status).to.equal(201);
    expect(repeat.body.data.historyItem.id).to.equal(first.body.data.historyItem.id);
    expect(repeat.body.data.historyItem.filters).to.deep.equal({ categoryId: 2 });
    expect(Object.keys(repeat.body.data.historyItem.filters)).to.deep.equal(['categoryId']);

    for (let i = 0; i < 22; i += 1) {
      const response = await request(app)
        .post('/api/searches/history')
        .set(authHeader(owner.token))
        .send({ query: `term ${i}` });
      expect(response.status).to.equal(201);
    }

    const listed = await request(app)
      .get('/api/searches/history')
      .set(authHeader(owner.token));
    expect(listed.status).to.equal(200);
    expect(listed.body.data.history).to.have.length(20);
    expect(listed.body.data.history[0].query).to.equal('term 21');

    const foreign = await request(app)
      .post('/api/searches/history')
      .set(authHeader(stranger.token))
      .send({ query: 'foreign only' });
    expect(foreign.status).to.equal(201);

    const cleared = await request(app)
      .delete('/api/searches/history')
      .set(authHeader(owner.token));
    expect(cleared.status).to.equal(204);
    const empty = await request(app).get('/api/searches/history').set(authHeader(owner.token));
    expect(empty.body.data.history).to.deep.equal([]);
    const strangerStill = await request(app)
      .get('/api/searches/history')
      .set(authHeader(stranger.token));
    expect(strangerStill.body.data.history).to.have.length(1);

    const invalid = await request(app)
      .post('/api/searches/history')
      .set(authHeader(owner.token))
      .send({ query: '' });
    expect(invalid.status).to.equal(400);
  });

  it('returns user-scoped suggestions across history, saved searches, tags, folders and notes', async function () {
    await createTag(owner.token, { name: 'quarterly' });
    await createFolder(owner.token, { name: 'Quarterly planning' });
    await createNote(owner.token, { title: 'Quarterly roadmap', content: '<p>q</p>' });
    await request(app)
      .post('/api/searches')
      .set(authHeader(owner.token))
      .send({ name: 'My quarterly view', query: 'quarterly', filters: {} });
    await request(app)
      .post('/api/searches/history')
      .set(authHeader(owner.token))
      .send({ query: 'quarterly history' });
    await createTag(stranger.token, { name: 'quarterly foreign' });

    const suggestions = await request(app)
      .get('/api/searches/suggestions')
      .query({ q: 'quarter' })
      .set(authHeader(owner.token));
    expect(suggestions.status).to.equal(200);
    const types = suggestions.body.data.suggestions.map((item) => item.type);
    expect(types).to.include.members(['history', 'saved', 'tag', 'folder', 'note']);
    expect(JSON.stringify(suggestions.body.data.suggestions)).to.not.include('foreign');
    const tagSuggestion = suggestions.body.data.suggestions.find((item) => item.type === 'tag');
    expect(tagSuggestion.value).to.equal('tag:"quarterly"');

    const emptyQuery = await request(app)
      .get('/api/searches/suggestions')
      .query({ q: '' })
      .set(authHeader(owner.token));
    expect(emptyQuery.body.data.suggestions.every((item) => ['history', 'saved'].includes(item.type)))
      .to.equal(true);

    const limited = await request(app)
      .get('/api/searches/suggestions')
      .query({ q: 'quarter', limit: 2 })
      .set(authHeader(owner.token));
    expect(limited.body.data.suggestions).to.have.length(2);

    const strangerSuggestions = await request(app)
      .get('/api/searches/suggestions')
      .query({ q: 'quarter' })
      .set(authHeader(stranger.token));
    expect(strangerSuggestions.body.data.suggestions.map((item) => item.label)).to.deep.equal([
      'quarterly foreign',
    ]);

    const unauthorized = await request(app).get('/api/searches/suggestions?q=x');
    expect(unauthorized.status).to.equal(401);
  });
});
