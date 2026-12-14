import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function createNote(token, body) {
  return request(app)
    .post('/api/notes')
    .set(authHeader(token))
    .send(body);
}

function importFile(token, payload, options = {}) {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return request(app)
    .post('/api/notes/import')
    .set(authHeader(token))
    .attach('file', Buffer.from(body), {
      filename: options.filename || 'notes.json',
      contentType: options.contentType || 'application/json',
    });
}

describe('notes search, filters, export and import', function () {
  let owner;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app);
  });

  it('finds notes through FULLTEXT search and LIKE fallback', async function () {
    await createNote(owner.token, { title: 'Alpha roadmap', content: '<p>hiking plans</p>' });
    await createNote(owner.token, { title: 'Budget', content: '<p>unique-token inside</p>' });

    const byTitle = await request(app)
      .get('/api/notes?search=roadmap')
      .set(authHeader(owner.token));
    const byShortToken = await request(app)
      .get('/api/notes?search=unique-token')
      .set(authHeader(owner.token));

    expect(byTitle.status).to.equal(200);
    expect(byTitle.body.data.notes).to.have.length(1);
    expect(byTitle.body.data.notes[0].title).to.equal('Alpha roadmap');
    expect(byShortToken.body.data.notes).to.have.length(1);
  });

  it('rejects an unknown query parameter instead of returning unfiltered notes', async function () {
    await createNote(owner.token, { title: 'Alpha roadmap' });

    const response = await request(app)
      .get('/api/notes?q=roadmap')
      .set(authHeader(owner.token));

    expect(response.status).to.equal(400);
    expect(response.body.success).to.equal(false);
    expect(response.body.error.code).to.equal('VALIDATION_ERROR');
    expect(response.body.error.message).to.contain('"q" is not allowed');
  });

  it('filters by created date range', async function () {
    const created = await createNote(owner.token, { title: 'Dated' });
    expect(created.status).to.equal(201);

    const past = new Date(Date.now() - 86400000).toISOString();
    const future = new Date(Date.now() + 86400000).toISOString();

    const inRange = await request(app)
      .get(`/api/notes?from=${past}&to=${future}`)
      .set(authHeader(owner.token));
    const beforeRange = await request(app)
      .get(`/api/notes?to=${past}`)
      .set(authHeader(owner.token));

    expect(inRange.body.data.notes).to.have.length(1);
    expect(beforeRange.body.data.notes).to.have.length(0);
  });

  it('sorts by title ascending', async function () {
    await createNote(owner.token, { title: 'Zebra' });
    await createNote(owner.token, { title: 'Apple' });

    const response = await request(app)
      .get('/api/notes?sort=title')
      .set(authHeader(owner.token));

    expect(response.body.data.notes.map((note) => note.title)).to.deep.equal(['Apple', 'Zebra']);
  });

  it('exports the current user\'s notes as an attachment', async function () {
    await createNote(owner.token, { title: 'Exported one' });
    await createNote(owner.token, { title: 'Exported two' });

    const response = await request(app)
      .get('/api/notes/export')
      .set(authHeader(owner.token));

    expect(response.status).to.equal(200);
    expect(response.headers['content-disposition']).to.include('attachment');
    expect(response.headers['content-disposition']).to.include('.json');
    // Streamed export: the document is the body itself, not a { success, data } envelope.
    const exported = JSON.parse(response.text);
    expect(exported.version).to.equal(1);
    expect(exported.notes).to.have.length(2);
  });

  it('re-imports its own export without rejecting the metadata fields', async function () {
    await createNote(owner.token, { title: 'Round trip one', content: '<p>alpha</p>' });
    await createNote(owner.token, { title: 'Round trip two', content: '<p>beta</p>' });

    const exported = await request(app)
      .get('/api/notes/export')
      .set(authHeader(owner.token));

    const response = await importFile(owner.token, JSON.parse(exported.text));

    expect(response.status).to.equal(201);
    expect(response.body.data.imported).to.equal(0);
    expect(response.body.data.skipped).to.equal(2);
  });

  it('imports notes and skips duplicates', async function () {
    await createNote(owner.token, { title: 'Already here', content: '<p>same</p>' });

    const payload = {
      notes: [
        { title: 'Already here', content: '<p>same</p>' },
        { title: 'Imported note', content: '<p>fresh</p><script>alert(1)</script>' },
      ],
    };

    const first = await importFile(owner.token, payload);
    expect(first.status).to.equal(201);
    expect(first.body.data.imported).to.equal(1);
    expect(first.body.data.skipped).to.equal(1);

    const second = await importFile(owner.token, payload);
    expect(second.body.data.imported).to.equal(0);
    expect(second.body.data.skipped).to.equal(2);

    const list = await request(app).get('/api/notes?search=Imported').set(authHeader(owner.token));
    expect(list.body.data.notes).to.have.length(1);
    expect(list.body.data.notes[0].content).to.not.include('<script>');
  });

  it('accepts a bare array payload', async function () {
    const response = await importFile(owner.token, [{ title: 'Bare array note' }]);

    expect(response.status).to.equal(201);
    expect(response.body.data.imported).to.equal(1);
  });

  it('rejects malformed imports', async function () {
    const missingFile = await request(app)
      .post('/api/notes/import')
      .set(authHeader(owner.token));
    const invalidJson = await importFile(owner.token, 'not json at all');
    const wrongType = await importFile(owner.token, [{ title: 'x' }], {
      filename: 'notes.txt',
      contentType: 'text/plain',
    });
    const wrongShape = await importFile(owner.token, { notes: 'nope' });

    expect(missingFile.status).to.equal(400);
    expect(missingFile.body.error.code).to.equal('FILE_REQUIRED');
    expect(invalidJson.status).to.equal(400);
    expect(invalidJson.body.error.code).to.equal('INVALID_JSON');
    expect(wrongType.status).to.equal(400);
    expect(wrongType.body.error.code).to.equal('UNSUPPORTED_FILE');
    expect(wrongShape.status).to.equal(400);
    expect(wrongShape.body.error.code).to.equal('INVALID_FORMAT');
  });
});
