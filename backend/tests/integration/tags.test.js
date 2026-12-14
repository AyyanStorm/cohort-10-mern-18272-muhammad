import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import db, { migrateLatest, truncateAll } from '../helpers/db.js';

function createTag(token, name) {
  return request(app).post('/api/tags').set(authHeader(token)).send({ name });
}

function listTags(token) {
  return request(app).get('/api/tags').set(authHeader(token));
}

async function createNote(token, title = 'A note') {
  const response = await request(app)
    .post('/api/notes')
    .set(authHeader(token))
    .send({ title, content: '<p>body</p>' });
  return response.body.data.note;
}

describe('user tags', function () {
  this.timeout(20000);

  let owner;
  let other;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app);
    other = await createUserAndToken(app);
  });

  it('lists only the caller’s tags with note counts', async function () {
    const work = (await createTag(owner.token, 'work')).body.data.tag;
    const home = (await createTag(owner.token, 'home')).body.data.tag;
    const noteA = await createNote(owner.token, 'A');
    const noteB = await createNote(owner.token, 'B');
    await createTag(other.token, 'foreign');

    await request(app).post(`/api/notes/${noteA.id}/tags`).set(authHeader(owner.token)).send({ tagId: work.id });
    await request(app).post(`/api/notes/${noteB.id}/tags`).set(authHeader(owner.token)).send({ tagId: work.id });

    const response = await listTags(owner.token);

    expect(response.status).to.equal(200);
    expect(response.body.data.tags).to.deep.equal([
      { id: home.id, name: 'home', noteCount: 0 },
      { id: work.id, name: 'work', noteCount: 2 },
    ]);

    const foreign = await listTags(other.token);
    expect(foreign.body.data.tags.map((tag) => tag.name)).to.deep.equal(['foreign']);
  });

  it('creates a tag with a sanitised name and rejects duplicates', async function () {
    const created = await createTag(owner.token, '  #  Deep   <b>Work</b>  ');

    expect(created.status).to.equal(201);
    expect(created.body.data.tag).to.include({ name: 'Deep Work', noteCount: 0 });

    const duplicate = await createTag(owner.token, 'deep work');
    expect(duplicate.status).to.equal(409);
    expect(duplicate.body.error.code).to.equal('TAG_EXISTS');

    // Same name is fine for another user.
    expect((await createTag(other.token, 'Deep Work')).status).to.equal(201);
  });

  it('validates the name: length, blank and markup-only input', async function () {
    expect((await createTag(owner.token, 'x'.repeat(51))).status).to.equal(400);
    expect((await createTag(owner.token, '   ')).status).to.equal(400);
    expect((await createTag(owner.token, '<b></b>')).status).to.equal(400);
    expect((await request(app).post('/api/tags').send({ name: 'x' })).status).to.equal(401);
  });

  it('renames a tag and refuses a name already in use', async function () {
    const work = (await createTag(owner.token, 'work')).body.data.tag;
    await createTag(owner.token, 'home');
    const note = await createNote(owner.token, 'Renamed');
    await request(app).post(`/api/notes/${note.id}/tags`).set(authHeader(owner.token)).send({ tagId: work.id });

    const renamed = await request(app)
      .patch(`/api/tags/${work.id}`)
      .set(authHeader(owner.token))
      .send({ name: '  office  ' });
    expect(renamed.status).to.equal(200);
    expect(renamed.body.data.tag).to.deep.equal({ id: work.id, name: 'office', noteCount: 1 });

    const clash = await request(app)
      .patch(`/api/tags/${work.id}`)
      .set(authHeader(owner.token))
      .send({ name: 'home' });
    expect(clash.status).to.equal(409);
    expect(clash.body.error.code).to.equal('TAG_EXISTS');

    const invalid = await request(app)
      .patch('/api/tags/not-a-number')
      .set(authHeader(owner.token))
      .send({ name: 'x' });
    expect(invalid.status).to.equal(400);
  });

  it('deletes a tag and cascades its note links', async function () {
    const tag = (await createTag(owner.token, 'temp')).body.data.tag;
    const note = await createNote(owner.token, 'Linked');
    await request(app).post(`/api/notes/${note.id}/tags`).set(authHeader(owner.token)).send({ tagId: tag.id });

    const removed = await request(app).delete(`/api/tags/${tag.id}`).set(authHeader(owner.token));

    expect(removed.status).to.equal(200);
    expect(removed.body.data).to.deep.equal({ id: tag.id });
    expect(await db('tags').where({ id: tag.id })).to.have.length(0);
    expect(await db('note_tags').where({ tag_id: tag.id })).to.have.length(0);
    expect(await db('notes').where({ id: note.id })).to.have.length(1);

    expect((await request(app).delete(`/api/tags/${tag.id}`).set(authHeader(owner.token))).status).to.equal(404);
  });

  it('attaches an existing tag by id and returns the note’s tags', async function () {
    const tag = (await createTag(owner.token, 'alpha')).body.data.tag;
    const note = await createNote(owner.token, 'Tagged');

    const attached = await request(app)
      .post(`/api/notes/${note.id}/tags`)
      .set(authHeader(owner.token))
      .send({ tagId: tag.id });
    expect(attached.status).to.equal(201);
    expect(attached.body.data.tags).to.deep.equal([{ id: tag.id, name: 'alpha' }]);

    // Attaching twice is harmless, not a duplicate row or an error.
    const again = await request(app)
      .post(`/api/notes/${note.id}/tags`)
      .set(authHeader(owner.token))
      .send({ tagId: tag.id });
    expect(again.status).to.equal(201);
    expect(again.body.data.tags).to.have.length(1);

    const fetched = await request(app).get(`/api/notes/${note.id}`).set(authHeader(owner.token));
    expect(fetched.body.data.note.tags).to.deep.equal([{ id: tag.id, name: 'alpha' }]);
  });

  it('creates a tag on the fly when attaching by name, reusing case-insensitive matches', async function () {
    const note = await createNote(owner.token, 'Tag by name');

    const first = await request(app)
      .post(`/api/notes/${note.id}/tags`)
      .set(authHeader(owner.token))
      .send({ name: '  Reading  ' });
    expect(first.status).to.equal(201);
    expect(first.body.data.tags).to.deep.equal([
      { id: first.body.data.tags[0].id, name: 'Reading' },
    ]);

    const second = await request(app)
      .post(`/api/notes/${note.id}/tags`)
      .set(authHeader(owner.token))
      .send({ name: 'reading' });
    expect(second.status).to.equal(201);
    expect(second.body.data.tags).to.have.length(1);
    expect(await db('tags').where({ user_id: owner.user.id })).to.have.length(1);

    const bad = await request(app)
      .post(`/api/notes/${note.id}/tags`)
      .set(authHeader(owner.token))
      .send({ name: '   ' });
    expect(bad.status).to.equal(400);
  });

  it('detaches a tag from a note and leaves other tags in place', async function () {
    const one = (await createTag(owner.token, 'one')).body.data.tag;
    const two = (await createTag(owner.token, 'two')).body.data.tag;
    const note = await createNote(owner.token, 'Two tags');
    for (const tag of [one, two]) {
      await request(app).post(`/api/notes/${note.id}/tags`).set(authHeader(owner.token)).send({ tagId: tag.id });
    }

    const detached = await request(app)
      .delete(`/api/notes/${note.id}/tags/${one.id}`)
      .set(authHeader(owner.token));

    expect(detached.status).to.equal(200);
    expect(detached.body.data.tags).to.deep.equal([{ id: two.id, name: 'two' }]);
    expect(await db('note_tags').where({ note_id: note.id })).to.have.length(1);
  });

  it('ownership: another user cannot rename or delete my tags', async function () {
    const mine = (await createTag(owner.token, 'private')).body.data.tag;

    const rename = await request(app)
      .patch(`/api/tags/${mine.id}`)
      .set(authHeader(other.token))
      .send({ name: 'hijacked' });
    expect(rename.status).to.equal(404);
    expect(rename.body.error.code).to.equal('TAG_NOT_FOUND');

    const remove = await request(app).delete(`/api/tags/${mine.id}`).set(authHeader(other.token));
    expect(remove.status).to.equal(404);

    const [row] = await db('tags').where({ id: mine.id });
    expect(row.name).to.equal('private');
  });

  it('ownership: another user cannot attach their tag to my note or mine to theirs', async function () {
    const myTag = (await createTag(owner.token, 'mine')).body.data.tag;
    const theirTag = (await createTag(other.token, 'theirs')).body.data.tag;
    const myNote = await createNote(owner.token, 'My note');
    const theirNote = await createNote(other.token, 'Their note');

    // Their tag id on my note.
    const crossAttach = await request(app)
      .post(`/api/notes/${myNote.id}/tags`)
      .set(authHeader(other.token))
      .send({ tagId: myTag.id });
    expect(crossAttach.status).to.equal(404);

    // My tag id on their note (they are not the owner of the tag).
    const stolenTag = await request(app)
      .post(`/api/notes/${theirNote.id}/tags`)
      .set(authHeader(other.token))
      .send({ tagId: myTag.id });
    expect(stolenTag.status).to.equal(404);

    // Their note id as me.
    const notMyNote = await request(app)
      .post(`/api/notes/${theirNote.id}/tags`)
      .set(authHeader(owner.token))
      .send({ tagId: myTag.id });
    expect(notMyNote.status).to.equal(404);

    // Directly attached for them, then try to detach with my cookie.
    await request(app)
      .post(`/api/notes/${theirNote.id}/tags`)
      .set(authHeader(other.token))
      .send({ tagId: theirTag.id });
    const crossDetach = await request(app)
      .delete(`/api/notes/${theirNote.id}/tags/${theirTag.id}`)
      .set(authHeader(owner.token));
    expect(crossDetach.status).to.equal(404);

    // My own detach attempt with their tag id on their note is also refused.
    const wrongTag = await request(app)
      .delete(`/api/notes/${theirNote.id}/tags/${myTag.id}`)
      .set(authHeader(other.token));
    expect(wrongTag.status).to.equal(404);

    expect(await db('note_tags').where({ note_id: myNote.id })).to.have.length(0);
    expect(await db('note_tags').where({ note_id: theirNote.id })).to.have.length(1);
  });

  it('filters the notes list to a tag id, but never another user’s tag', async function () {
    const work = (await createTag(owner.token, 'work')).body.data.tag;
    const home = (await createTag(owner.token, 'home')).body.data.tag;
    const workNote = await createNote(owner.token, 'Work note');
    const homeNote = await createNote(owner.token, 'Home note');
    const untagged = await createNote(owner.token, 'Untagged note');

    await request(app)
      .post(`/api/notes/${workNote.id}/tags`)
      .set(authHeader(owner.token))
      .send({ tagId: work.id });
    await request(app)
      .post(`/api/notes/${homeNote.id}/tags`)
      .set(authHeader(owner.token))
      .send({ tagId: home.id });

    const filtered = await request(app)
      .get('/api/notes')
      .query({ tag: work.id })
      .set(authHeader(owner.token));

    expect(filtered.status).to.equal(200);
    expect(filtered.body.data.notes.map((note) => note.title)).to.deep.equal(['Work note']);
    expect(filtered.body.data.total).to.equal(1);
    expect(filtered.body.data.notes[0].id).to.not.equal(untagged.id);

    // Another user's tag id is not usable as a filter and leaks nothing.
    const foreign = await request(app)
      .get('/api/notes')
      .query({ tag: work.id })
      .set(authHeader(other.token));
    expect(foreign.status).to.equal(200);
    expect(foreign.body.data.notes).to.deep.equal([]);
    expect(foreign.body.data.total).to.equal(0);

    // Non-numeric tag ids are rejected by the strict query validator.
    const invalid = await request(app)
      .get('/api/notes')
      .query({ tag: 'work' })
      .set(authHeader(owner.token));
    expect(invalid.status).to.equal(400);
    expect(invalid.body.error.code).to.equal('VALIDATION_ERROR');
  });
});
