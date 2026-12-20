import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function createCategory(token, body) {
  return request(app).post('/api/categories').set(authHeader(token)).send(body);
}

function updateCategory(token, id, body) {
  return request(app).patch(`/api/categories/${id}`).set(authHeader(token)).send(body);
}

function listCategories(token) {
  return request(app).get('/api/categories').set(authHeader(token));
}

function createNote(token, body) {
  return request(app).post('/api/notes').set(authHeader(token)).send(body);
}

function bulk(token, body) {
  return request(app).post('/api/notes/bulk').set(authHeader(token)).send(body);
}

function getNote(token, id) {
  return request(app).get(`/api/notes/${id}`).set(authHeader(token));
}

describe('nested folders and bulk note management', function () {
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

  it('creates, lists and moves nested folders with parentId', async function () {
    const root = await createCategory(owner.token, { name: 'Work' });
    expect(root.status).to.equal(201);
    expect(root.body.data.category).to.include({ name: 'Work', parentId: null });

    const child = await createCategory(owner.token, {
      name: 'Projects',
      parentId: root.body.data.category.id,
    });
    expect(child.status).to.equal(201);
    expect(child.body.data.category).to.include({
      name: 'Projects',
      parentId: root.body.data.category.id,
    });

    const grandchild = await createCategory(owner.token, {
      name: 'Website',
      parentId: child.body.data.category.id,
    });
    expect(grandchild.status).to.equal(201);
    expect(grandchild.body.data.category.parentId).to.equal(child.body.data.category.id);

    const listed = await listCategories(owner.token);
    expect(listed.status).to.equal(200);
    const byName = Object.fromEntries(
      listed.body.data.categories.map((category) => [category.name, category]),
    );
    expect(byName.Work.parentId).to.equal(null);
    expect(byName.Projects.parentId).to.equal(byName.Work.id);
    expect(byName.Website.parentId).to.equal(byName.Projects.id);

    const moved = await updateCategory(owner.token, grandchild.body.data.category.id, {
      parentId: null,
    });
    expect(moved.status).to.equal(200);
    expect(moved.body.data.category.parentId).to.equal(null);
  });

  it('rejects cross-user parents, self/descendant cycles and excessive depth', async function () {
    const strangerFolder = await createCategory(stranger.token, { name: 'Elsewhere' });
    const foreignParent = await createCategory(owner.token, {
      name: 'Borrowed',
      parentId: strangerFolder.body.data.category.id,
    });
    expect(foreignParent.status).to.equal(404);
    expect(foreignParent.body.error.code).to.equal('CATEGORY_NOT_FOUND');

    const root = (await createCategory(owner.token, { name: 'Level 0' })).body.data.category;
    const level1 = (
      await createCategory(owner.token, { name: 'Level 1', parentId: root.id })
    ).body.data.category;
    const level2 = (
      await createCategory(owner.token, { name: 'Level 2', parentId: level1.id })
    ).body.data.category;
    const level3 = (
      await createCategory(owner.token, { name: 'Level 3', parentId: level2.id })
    ).body.data.category;
    const level4 = (
      await createCategory(owner.token, { name: 'Level 4', parentId: level3.id })
    ).body.data.category;
    expect(level4.parentId).to.equal(level3.id);

    const tooDeep = await createCategory(owner.token, {
      name: 'Level 5',
      parentId: level4.id,
    });
    expect(tooDeep.status).to.equal(400);
    expect(tooDeep.body.error.code).to.equal('CATEGORY_DEPTH');

    const selfParent = await updateCategory(owner.token, root.id, { parentId: root.id });
    expect(selfParent.status).to.equal(400);
    expect(selfParent.body.error.code).to.equal('CATEGORY_CYCLE');

    const descendantParent = await updateCategory(owner.token, root.id, {
      parentId: level2.id,
    });
    expect(descendantParent.status).to.equal(400);
    expect(descendantParent.body.error.code).to.equal('CATEGORY_CYCLE');

    const subtreeTooDeep = await updateCategory(owner.token, level2.id, { parentId: level1.id });
    expect(subtreeTooDeep.status).to.equal(200);
  });

  it('promotes subfolders and keeps notes when deleting a parent folder', async function () {
    const parent = (await createCategory(owner.token, { name: 'Parent' })).body.data.category;
    const child = (
      await createCategory(owner.token, { name: 'Child', parentId: parent.id })
    ).body.data.category;
    const note = (
      await createNote(owner.token, { title: 'In child', content: '<p>x</p>', folder: 'Child' })
    ).body.data.note;
    expect(note.folder_id).to.equal(child.id);

    const removed = await request(app)
      .delete(`/api/categories/${parent.id}`)
      .set(authHeader(owner.token));
    expect(removed.status).to.equal(200);

    const listed = await listCategories(owner.token);
    expect(listed.body.data.categories.map((category) => category.name)).to.deep.equal(['Child']);
    expect(listed.body.data.categories[0].parentId).to.equal(null);

    const fetched = await getNote(owner.token, note.id);
    expect(fetched.status).to.equal(200);
    expect(fetched.body.data.note.folder_id).to.equal(child.id);
  });

  it('bulk moves notes between folders and to uncategorised, scoped to the owner', async function () {
    const folder = (await createCategory(owner.token, { name: 'Archive' })).body.data.category;
    const strangerFolder = (await createCategory(stranger.token, { name: 'Theirs' })).body.data
      .category;
    const first = (
      await createNote(owner.token, { title: 'One', content: '<p>1</p>' })
    ).body.data.note;
    const second = (
      await createNote(owner.token, { title: 'Two', content: '<p>2</p>' })
    ).body.data.note;
    const strangerNote = (
      await createNote(stranger.token, { title: 'Not mine', content: '<p>s</p>' })
    ).body.data.note;

    const moved = await bulk(owner.token, {
      ids: [first.id, second.id],
      action: 'move',
      folderId: folder.id,
    });
    expect(moved.status).to.equal(200);
    expect(moved.body.data).to.include({ updated: 2 });
    for (const id of [first.id, second.id]) {
      const fetched = await getNote(owner.token, id);
      expect(fetched.body.data.note.folder_id).to.equal(folder.id);
    }

    const foreignMove = await bulk(owner.token, {
      ids: [strangerNote.id],
      action: 'move',
      folderId: folder.id,
    });
    expect(foreignMove.status).to.equal(200);
    expect(foreignMove.body.data.updated).to.equal(0);

    const badFolder = await bulk(owner.token, {
      ids: [first.id],
      action: 'move',
      folderId: strangerFolder.id,
    });
    expect(badFolder.status).to.equal(404);
    expect(badFolder.body.error.code).to.equal('CATEGORY_NOT_FOUND');

    const unassigned = await bulk(owner.token, {
      ids: [first.id, second.id],
      action: 'move',
      folderId: null,
    });
    expect(unassigned.status).to.equal(200);
    expect(unassigned.body.data.updated).to.equal(2);
    expect((await getNote(owner.token, first.id)).body.data.note.folder_id).to.equal(null);
  });

  it('bulk archives, unarchives, trashes and restores notes', async function () {
    const first = (
      await createNote(owner.token, { title: 'One', content: '<p>1</p>' })
    ).body.data.note;
    const second = (
      await createNote(owner.token, { title: 'Two', content: '<p>2</p>' })
    ).body.data.note;
    const ids = [first.id, second.id];

    const archived = await bulk(owner.token, { ids, action: 'archive' });
    expect(archived.status).to.equal(200);
    expect(archived.body.data.updated).to.equal(2);
    const archivedNote = (await getNote(owner.token, first.id)).body.data.note;
    expect(archivedNote.archived_at).to.be.a('string');
    expect(archivedNote.updated_at).to.equal(first.updated_at);

    const unarchived = await bulk(owner.token, { ids, action: 'unarchive' });
    expect(unarchived.status).to.equal(200);
    expect(unarchived.body.data.updated).to.equal(2);
    expect((await getNote(owner.token, first.id)).body.data.note.archived_at).to.equal(null);

    const trashed = await bulk(owner.token, { ids, action: 'trash' });
    expect(trashed.status).to.equal(200);
    expect(trashed.body.data.updated).to.equal(2);
    expect((await getNote(owner.token, first.id)).status).to.equal(404);
    const trashList = await request(app)
      .get('/api/notes?view=trash')
      .set(authHeader(owner.token));
    expect(trashList.body.data.notes.map((note) => note.id).sort()).to.deep.equal(
      ids.slice().sort(),
    );

    const restored = await bulk(owner.token, { ids, action: 'restore' });
    expect(restored.status).to.equal(200);
    expect(restored.body.data.updated).to.equal(2);
    expect((await getNote(owner.token, first.id)).status).to.equal(200);
  });

  it('validates bulk payloads and requires folderId for move', async function () {
    const note = (
      await createNote(owner.token, { title: 'One', content: '<p>1</p>' })
    ).body.data.note;

    const missingFolder = await bulk(owner.token, { ids: [note.id], action: 'move' });
    expect(missingFolder.status).to.equal(400);

    const emptyIds = await bulk(owner.token, { ids: [], action: 'archive' });
    expect(emptyIds.status).to.equal(400);

    const badAction = await bulk(owner.token, { ids: [note.id], action: 'explode' });
    expect(badAction.status).to.equal(400);

    const tooMany = await bulk(owner.token, {
      ids: Array.from({ length: 101 }, (_, index) => index + 1),
      action: 'archive',
    });
    expect(tooMany.status).to.equal(400);
  });
});
