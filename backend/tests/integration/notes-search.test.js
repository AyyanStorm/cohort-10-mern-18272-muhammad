import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function createNote(token, body) {
  return request(app).post('/api/notes').set(authHeader(token)).send(body);
}

async function search(token, term) {
  return request(app)
    .get('/api/notes')
    .query({ search: term })
    .set(authHeader(token));
}

describe('notes search (ngram)', function () {
  let owner;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app);
  });

  it('matches a partial word inside a title', async function () {
    await createNote(owner.token, { title: 'Pagination notes', content: '<p>Load more behaviour</p>' });
    await createNote(owner.token, { title: 'Unrelated memo', content: '<p>nothing here</p>' });

    const response = await search(owner.token, 'pagin');

    expect(response.status).to.equal(200);
    expect(response.body.data.notes.map((note) => note.title)).to.deep.equal(['Pagination notes']);
  });

  it('matches a partial word inside content', async function () {
    await createNote(owner.token, { title: 'Misc', content: '<p>The extraordinary offsite agenda</p>' });

    const response = await search(owner.token, 'extraord');

    expect(response.status).to.equal(200);
    expect(response.body.data.notes).to.have.length(1);
  });

  it('matches every token of a multi-word search', async function () {
    await createNote(owner.token, { title: 'Quarterly planning', content: '<p>budget review</p>' });
    await createNote(owner.token, { title: 'Weekly planning', content: '<p>standup notes</p>' });

    const response = await search(owner.token, 'quart plan');

    expect(response.status).to.equal(200);
    expect(response.body.data.notes.map((note) => note.title)).to.deep.equal(['Quarterly planning']);
  });

  it('does not fail on boolean operators in the term', async function () {
    await createNote(owner.token, { title: 'Alpha plan', content: '<p>draft</p>' });

    const response = await search(owner.token, 'c++ (draft) @home <tag> ~fuzzy "quoted" -minus *');

    expect(response.status).to.equal(200);
    expect(response.body.data.notes).to.be.an('array');

    // Wrapping a real word in operators still finds it.
    const quoted = await search(owner.token, '"draft"');
    expect(quoted.status).to.equal(200);
    expect(quoted.body.data.notes.map((note) => note.title)).to.deep.equal(['Alpha plan']);
  });

  it('treats a leading minus as text rather than exclusion', async function () {
    await createNote(owner.token, { title: 'Alpha plan', content: '<p>first</p>' });
    await createNote(owner.token, { title: 'Beta plan', content: '<p>second</p>' });

    const response = await search(owner.token, '-alpha');

    expect(response.status).to.equal(200);
    expect(response.body.data.notes.map((note) => note.title)).to.deep.equal(['Alpha plan']);
  });

  it('matches "meet" against the longer word "meeting"', async function () {
    await createNote(owner.token, {
      title: 'Team meeting notes',
      content: '<p>Agenda for Monday</p>',
    });
    await createNote(owner.token, { title: 'Shopping list', content: '<p>milk and bread</p>' });

    const response = await search(owner.token, 'meet');

    expect(response.status).to.equal(200);
    expect(response.body.data.notes.map((note) => note.title)).to.deep.equal([
      'Team meeting notes',
    ]);
  });

  it('returns an empty list without an error for symbols-only input', async function () {
    await createNote(owner.token, { title: 'Alpha plan', content: '<p>first</p>' });

    for (const term of ['+ - @ ( ) < > ~ * "', '+++ --- ***', '@@@', '(((', '<<<>>>']) {
      const response = await search(owner.token, term);

      expect(response.status, term).to.equal(200);
      expect(response.body.success, term).to.equal(true);
      expect(response.body.data.notes, term).to.deep.equal([]);
    }
  });
});
