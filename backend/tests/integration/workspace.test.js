import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function createNote(token, body) {
  return request(app)
    .post('/api/notes')
    .set(authHeader(token))
    .send(body);
}

function updateNote(token, id, body) {
  return request(app).put(`/api/notes/${id}`).set(authHeader(token)).send(body);
}

function listNotes(token, query = '') {
  return request(app).get(`/api/notes${query}`).set(authHeader(token));
}

describe('notes workspace states', function () {
  this.timeout(20000);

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

  it('defaults new notes to unpinned, not favorite and active', async function () {
    const created = await createNote(owner.token, { title: 'Fresh note', content: '<p>body</p>' });
    expect(created.status).to.equal(201);
    expect(created.body.data.note).to.include({
      pinned: false,
      favorite: false,
      archived_at: null,
      deleted_at: null,
    });
  });

  it('pins, favorites and archives a note and keeps those states after reload', async function () {
    const created = await createNote(owner.token, { title: 'Stateful', content: '<p>body</p>' });
    const id = created.body.data.note.id;

    const pinned = await updateNote(owner.token, id, { pinned: true, favorite: true });
    expect(pinned.status).to.equal(200);
    expect(pinned.body.data.note).to.include({ pinned: true, favorite: true, archived_at: null });
    const originalUpdatedAt = pinned.body.data.note.updated_at;

    const fetched = await request(app).get(`/api/notes/${id}`).set(authHeader(owner.token));
    expect(fetched.body.data.note).to.include({ pinned: true, favorite: true });
    expect(fetched.body.data.note.updated_at).to.equal(originalUpdatedAt);

    expect((await listNotes(owner.token, '?view=pinned')).body.data.notes.map((n) => n.id)).to.deep.equal([id]);
    expect((await listNotes(owner.token, '?view=favorites')).body.data.notes.map((n) => n.id)).to.deep.equal([id]);

    const archived = await updateNote(owner.token, id, { archived: true });
    expect(archived.status).to.equal(200);
    expect(archived.body.data.note.archived_at).to.be.a('string');

    expect((await listNotes(owner.token)).body.data.notes).to.have.length(0);
    expect((await listNotes(owner.token, '?view=archive')).body.data.notes.map((n) => n.id)).to.deep.equal([id]);
    expect((await request(app).get(`/api/notes/${id}`).set(authHeader(owner.token))).status).to.equal(200);

    const restored = await updateNote(owner.token, id, { archived: false });
    expect(restored.body.data.note.archived_at).to.equal(null);
    expect((await listNotes(owner.token)).body.data.notes.map((n) => n.id)).to.deep.equal([id]);
  });

  it('shows pinned notes first in All Notes and keeps the selected sort within each group', async function () {
    const alpha = (await createNote(owner.token, { title: 'Alpha', content: '<p>a</p>' })).body.data.note;
    const beta = (await createNote(owner.token, { title: 'Beta', content: '<p>b</p>' })).body.data.note;
    const gamma = (await createNote(owner.token, { title: 'Gamma', content: '<p>g</p>' })).body.data.note;

    await updateNote(owner.token, beta.id, { pinned: true });

    const byTitle = await listNotes(owner.token, '?sort=title');
    expect(byTitle.body.data.notes.map((n) => n.title)).to.deep.equal(['Beta', 'Alpha', 'Gamma']);

    const byTitleDesc = await listNotes(owner.token, '?sort=title_desc');
    expect(byTitleDesc.body.data.notes.map((n) => n.title)).to.deep.equal(['Beta', 'Gamma', 'Alpha']);

    const newest = await listNotes(owner.token, '?sort=newest');
    expect(newest.body.data.notes[0].id).to.equal(beta.id);
    expect(newest.body.data.notes).to.have.length(3);
    expect(alpha.id).to.be.a('number');
    expect(gamma.id).to.be.a('number');
  });

  it('moves deleted notes to Trash, restores them and supports permanent deletion', async function () {
    const created = await createNote(owner.token, { title: 'Trash me', content: '<p>body</p>' });
    const id = created.body.data.note.id;

    const removed = await request(app).delete(`/api/notes/${id}`).set(authHeader(owner.token));
    expect(removed.status).to.equal(204);

    expect((await request(app).get(`/api/notes/${id}`).set(authHeader(owner.token))).status).to.equal(404);
    expect((await listNotes(owner.token)).body.data.notes).to.have.length(0);
    const trash = await listNotes(owner.token, '?view=trash');
    expect(trash.body.data.notes).to.have.length(1);
    expect(trash.body.data.notes[0].deleted_at).to.be.a('string');

    const restored = await request(app)
      .post(`/api/notes/${id}/restore`)
      .set(authHeader(owner.token));
    expect(restored.status).to.equal(200);
    expect(restored.body.data.note.deleted_at).to.equal(null);
    expect((await listNotes(owner.token)).body.data.notes.map((n) => n.id)).to.deep.equal([id]);

    await request(app).delete(`/api/notes/${id}`).set(authHeader(owner.token));
    const permanent = await request(app)
      .delete(`/api/notes/${id}/permanent`)
      .set(authHeader(owner.token));
    expect(permanent.status).to.equal(204);
    expect((await listNotes(owner.token, '?view=trash')).body.data.notes).to.have.length(0);
    expect(await db('notes').where({ id })).to.have.length(0);
  });

  it('prevents another user from restoring or permanently deleting a trashed note', async function () {
    const created = await createNote(owner.token, { title: 'Mine', content: '<p>body</p>' });
    const id = created.body.data.note.id;
    await request(app).delete(`/api/notes/${id}`).set(authHeader(owner.token));

    const restore = await request(app)
      .post(`/api/notes/${id}/restore`)
      .set(authHeader(stranger.token));
    const permanent = await request(app)
      .delete(`/api/notes/${id}/permanent`)
      .set(authHeader(stranger.token));

    expect(restore.status).to.equal(403);
    expect(permanent.status).to.equal(403);
    expect(await db('notes').where({ id })).to.have.length(1);
  });

  it('returns workspace counts that ignore archived and trashed notes', async function () {
    const a = (await createNote(owner.token, { title: 'A', content: '<p>a</p>' })).body.data.note;
    const b = (await createNote(owner.token, { title: 'B', content: '<p>b</p>' })).body.data.note;
    const c = (await createNote(owner.token, { title: 'C', content: '<p>c</p>' })).body.data.note;

    await updateNote(owner.token, a.id, { pinned: true, favorite: true });
    await updateNote(owner.token, b.id, { archived: true });
    await request(app).delete(`/api/notes/${c.id}`).set(authHeader(owner.token));

    const response = await request(app).get('/api/notes/counts').set(authHeader(owner.token));
    expect(response.status).to.equal(200);
    expect(response.body.data.counts).to.deep.equal({
      all: 1,
      recent: 1,
      viewed: 0,
      pinned: 1,
      favorites: 1,
      archive: 1,
      trash: 1,
    });
  });

  it('filters by category, tag and date and searches category and tag names', async function () {
    const category = (
      await request(app)
        .post('/api/categories')
        .set(authHeader(owner.token))
        .send({ name: 'Operating Systems' })
    ).body.data.category;
    const tag = (
      await request(app).post('/api/tags').set(authHeader(owner.token)).send({ name: 'deadline' })
    ).body.data.tag;

    const filed = (
      await createNote(owner.token, {
        title: 'Kernel revision',
        content: '<p>page tables</p>',
        folder: 'Operating Systems',
      })
    ).body.data.note;
    await createNote(owner.token, { title: 'Garden', content: '<p>tomatoes</p>' });
    await request(app)
      .post(`/api/notes/${filed.id}/tags`)
      .set(authHeader(owner.token))
      .send({ tagId: tag.id });

    const byCategory = await listNotes(owner.token, `?category=${category.id}`);
    expect(byCategory.body.data.notes.map((n) => n.id)).to.deep.equal([filed.id]);
    expect(byCategory.body.data.notes[0].tags.map((t) => t.name)).to.deep.equal(['deadline']);

    const byTag = await listNotes(owner.token, `?tag=${tag.id}`);
    expect(byTag.body.data.notes.map((n) => n.id)).to.deep.equal([filed.id]);

    const searchCategory = await listNotes(owner.token, '?search=Operating');
    expect(searchCategory.body.data.notes.map((n) => n.id)).to.deep.equal([filed.id]);

    const searchTag = await listNotes(owner.token, '?search=deadline');
    expect(searchTag.body.data.notes.map((n) => n.id)).to.deep.equal([filed.id]);

    const future = await listNotes(owner.token, '?from=2099-01-01');
    expect(future.body.data.notes).to.have.length(0);
  });

  it('manages categories and keeps notes when a category is deleted', async function () {
    const created = await request(app)
      .post('/api/categories')
      .set(authHeader(owner.token))
      .send({ name: '  Work  ' });
    expect(created.status).to.equal(201);
    expect(created.body.data.category).to.include({ name: 'Work', noteCount: 0 });
    const category = created.body.data.category;

    const duplicate = await request(app)
      .post('/api/categories')
      .set(authHeader(owner.token))
      .send({ name: 'work' });
    expect(duplicate.status).to.equal(409);
    expect(duplicate.body.error.code).to.equal('CATEGORY_EXISTS');

    const note = (
      await createNote(owner.token, {
        title: 'Assigned',
        content: '<p>body</p>',
        folder: 'Work',
      })
    ).body.data.note;

    const listed = await request(app).get('/api/categories').set(authHeader(owner.token));
    expect(listed.body.data.categories).to.have.length(1);
    expect(listed.body.data.categories[0]).to.include({ name: 'Work', noteCount: 1 });

    const renamed = await request(app)
      .patch(`/api/categories/${category.id}`)
      .set(authHeader(owner.token))
      .send({ name: 'Office' });
    expect(renamed.status).to.equal(200);
    expect(renamed.body.data.category.name).to.equal('Office');

    const updatedNote = await request(app)
      .get(`/api/notes/${note.id}`)
      .set(authHeader(owner.token));
    expect(updatedNote.body.data.note.folder).to.equal('Office');

    const foreignRename = await request(app)
      .patch(`/api/categories/${category.id}`)
      .set(authHeader(stranger.token))
      .send({ name: 'Hijack' });
    expect(foreignRename.status).to.equal(404);

    const removed = await request(app)
      .delete(`/api/categories/${category.id}`)
      .set(authHeader(owner.token));
    expect(removed.status).to.equal(200);

    const keptNote = await request(app)
      .get(`/api/notes/${note.id}`)
      .set(authHeader(owner.token));
    expect(keptNote.status).to.equal(200);
    expect(keptNote.body.data.note.folder).to.equal(null);
  });

  it('stops tag note counts from including archived or trashed notes', async function () {
    const tag = (
      await request(app).post('/api/tags').set(authHeader(owner.token)).send({ name: 'shared' })
    ).body.data.tag;
    const active = (await createNote(owner.token, { title: 'Active', content: '<p>a</p>' })).body.data.note;
    const archived = (await createNote(owner.token, { title: 'Archived', content: '<p>b</p>' })).body.data.note;

    await request(app)
      .post(`/api/notes/${active.id}/tags`)
      .set(authHeader(owner.token))
      .send({ tagId: tag.id });
    await request(app)
      .post(`/api/notes/${archived.id}/tags`)
      .set(authHeader(owner.token))
      .send({ tagId: tag.id });
    await updateNote(owner.token, archived.id, { archived: true });

    const listed = await request(app).get('/api/tags').set(authHeader(owner.token));
    expect(listed.body.data.tags[0]).to.include({ name: 'shared', noteCount: 1 });
  });
});
