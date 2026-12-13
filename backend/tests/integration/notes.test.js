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

describe('notes API', function () {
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

  it('creates and returns a sanitised note', async function () {
    const response = await createNote(owner.token, {
      title: '  Shopping  ',
      content: '<p>Milk</p><script>alert("xss")</script><img src=x onerror="alert(1)">',
    });

    expect(response.status).to.equal(201);
    expect(response.body.data.note.title).to.equal('Shopping');
    expect(response.body.data.note.content).to.include('<p>Milk</p>');
    expect(response.body.data.note.content).to.not.include('<script>');
    expect(response.body.data.note.content).to.not.include('onerror');
    expect(response.body.data.note.user_id).to.equal(owner.user.id);
  });

  it('accepts a note that only has content, so a title can be suggested', async function () {
    const response = await createNote(owner.token, { content: '<p>Body without a title</p>' });

    expect(response.status).to.equal(201);
    expect(response.body.data.note.title).to.equal('');
    expect(response.body.data.note.content).to.equal('<p>Body without a title</p>');
  });

  it('rejects a note with neither a title nor content', async function () {
    const response = await createNote(owner.token, {});

    expect(response.status).to.equal(400);
    expect(response.body.error.message).to.match(/title or some content/i);
  });

  it('stores, returns and clears a folder', async function () {
    const created = await createNote(owner.token, {
      title: 'Filed note',
      content: '<p>body</p>',
      folder: 'Operating Systems',
    });

    expect(created.status).to.equal(201);
    expect(created.body.data.note.folder).to.equal('Operating Systems');
    expect(created.body.data.note.folder_id).to.be.a('number');

    const listed = await request(app).get('/api/notes').set(authHeader(owner.token));
    expect(listed.body.data.notes[0].folder).to.equal('Operating Systems');

    const cleared = await request(app)
      .put(`/api/notes/${created.body.data.note.id}`)
      .set(authHeader(owner.token))
      .send({ folder: '' });

    expect(cleared.status).to.equal(200);
    expect(cleared.body.data.note.folder).to.equal(null);
    expect(cleared.body.data.note.folder_id).to.equal(null);
  });

  it('lists only the current user\'s notes', async function () {
    await createNote(owner.token, { title: 'Owner note' });
    await createNote(stranger.token, { title: 'Stranger note' });

    const response = await request(app).get('/api/notes').set(authHeader(owner.token));

    expect(response.status).to.equal(200);
    expect(response.body.data.notes).to.have.length(1);
    expect(response.body.data.notes[0].title).to.equal('Owner note');
  });

  it('returns a single note to its owner', async function () {
    const created = await createNote(owner.token, { title: 'Read me', content: '<p>body</p>' });

    const response = await request(app)
      .get(`/api/notes/${created.body.data.note.id}`)
      .set(authHeader(owner.token));

    expect(response.status).to.equal(200);
    expect(response.body.data.note.content).to.equal('<p>body</p>');
  });

  it('prevents another user from reading, updating or deleting a note', async function () {
    const created = await createNote(owner.token, { title: 'Private' });
    const id = created.body.data.note.id;

    const read = await request(app).get(`/api/notes/${id}`).set(authHeader(stranger.token));
    const update = await request(app)
      .put(`/api/notes/${id}`)
      .set(authHeader(stranger.token))
      .send({ title: 'Hijacked' });
    const remove = await request(app).delete(`/api/notes/${id}`).set(authHeader(stranger.token));

    expect(read.status).to.equal(403);
    expect(read.body.error.code).to.equal('NOTE_FORBIDDEN');
    expect(update.status).to.equal(403);
    expect(remove.status).to.equal(403);

    const stillThere = await request(app)
      .get(`/api/notes/${id}`)
      .set(authHeader(owner.token));
    expect(stillThere.status).to.equal(200);
    expect(stillThere.body.data.note.title).to.equal('Private');
  });

  it('returns 404 for a note that does not exist', async function () {
    const response = await request(app).get('/api/notes/999999').set(authHeader(owner.token));

    expect(response.status).to.equal(404);
    expect(response.body.error.code).to.equal('NOTE_NOT_FOUND');
  });

  it('rejects invalid payloads and ids', async function () {
    const noTitle = await createNote(owner.token, { title: '   ' });
    const badId = await request(app).get('/api/notes/abc').set(authHeader(owner.token));

    expect(noTitle.status).to.equal(400);
    expect(noTitle.body.error.code).to.equal('VALIDATION_ERROR');
    expect(badId.status).to.equal(400);
    expect(badId.body.error.code).to.equal('INVALID_ID');
  });

  it('updates a note and bumps updated_at semantics', async function () {
    const created = await createNote(owner.token, { title: 'Draft', content: '<p>v1</p>' });

    const response = await request(app)
      .put(`/api/notes/${created.body.data.note.id}`)
      .set(authHeader(owner.token))
      .send({ title: 'Final', content: '<p>v2</p>' });

    expect(response.status).to.equal(200);
    expect(response.body.data.note.title).to.equal('Final');
    expect(response.body.data.note.content).to.equal('<p>v2</p>');
  });

  it('deletes a note and then reports 404', async function () {
    const created = await createNote(owner.token, { title: 'Temporary' });
    const id = created.body.data.note.id;

    const removed = await request(app).delete(`/api/notes/${id}`).set(authHeader(owner.token));
    const after = await request(app).get(`/api/notes/${id}`).set(authHeader(owner.token));

    expect(removed.status).to.equal(204);
    expect(after.status).to.equal(404);
  });

  it('paginates the list', async function () {
    await createNote(owner.token, { title: 'One' });
    await createNote(owner.token, { title: 'Two' });
    await createNote(owner.token, { title: 'Three' });

    const first = await request(app)
      .get('/api/notes?page=1&limit=2')
      .set(authHeader(owner.token));
    const second = await request(app)
      .get('/api/notes?page=2&limit=2')
      .set(authHeader(owner.token));

    expect(first.body.data.notes).to.have.length(2);
    expect(first.body.data.pagination).to.deep.equal({
      page: 1,
      limit: 2,
      total: 3,
      pages: 2,
      hasMore: true,
    });
    expect(first.body.data.total).to.equal(3);
    expect(first.body.data.hasMore).to.equal(true);
    expect(second.body.data.notes).to.have.length(1);
    expect(second.body.data.pagination.hasMore).to.equal(false);
    expect(second.body.data.hasMore).to.equal(false);
  });

  it('searches titles and content', async function () {
    await createNote(owner.token, { title: 'Alpha plan', content: '<p>nothing</p>' });
    await createNote(owner.token, { title: 'Beta plan', content: '<p>unique-token</p>' });

    const byContent = await request(app)
      .get('/api/notes?search=unique-token')
      .set(authHeader(owner.token));
    const byTitle = await request(app)
      .get('/api/notes?search=Alpha')
      .set(authHeader(owner.token));

    expect(byContent.body.data.notes).to.have.length(1);
    expect(byContent.body.data.notes[0].title).to.equal('Beta plan');
    expect(byTitle.body.data.notes).to.have.length(1);
    expect(byTitle.body.data.notes[0].title).to.equal('Alpha plan');
  });

  it('requires authentication', async function () {
    const response = await request(app).get('/api/notes');

    expect(response.status).to.equal(401);
    expect(response.body.error.code).to.equal('UNAUTHENTICATED');
  });
});
