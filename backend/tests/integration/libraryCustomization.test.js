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

function createTag(token, body) {
  return request(app).post('/api/tags').set(authHeader(token)).send(body);
}

function updateTag(token, id, body) {
  return request(app).patch(`/api/tags/${id}`).set(authHeader(token)).send(body);
}

function listTags(token) {
  return request(app).get('/api/tags').set(authHeader(token));
}

describe('folder and tag customization', function () {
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

  it('creates folders with color, icon, pinned and favorite, and defaults them otherwise', async function () {
    const plain = await createCategory(owner.token, { name: 'Plain' });
    expect(plain.status).to.equal(201);
    expect(plain.body.data.category).to.include({
      name: 'Plain',
      color: null,
      icon: null,
      pinned: false,
      favorite: false,
    });

    const styled = await createCategory(owner.token, {
      name: 'Clients',
      color: '#6EA8D8',
      icon: '💼',
      pinned: true,
      favorite: true,
    });
    expect(styled.status).to.equal(201);
    expect(styled.body.data.category).to.include({
      name: 'Clients',
      color: '#6EA8D8',
      icon: '💼',
      pinned: true,
      favorite: true,
    });

    const listed = await listCategories(owner.token);
    const byName = Object.fromEntries(
      listed.body.data.categories.map((category) => [category.name, category]),
    );
    expect(byName.Clients).to.include({
      color: '#6EA8D8',
      icon: '💼',
      pinned: true,
      favorite: true,
    });
    expect(byName.Plain).to.include({ color: null, icon: null, pinned: false, favorite: false });
  });

  it('updates folder appearance without changing its name or parent, and clears nullable fields', async function () {
    const parent = (await createCategory(owner.token, { name: 'Parent' })).body.data.category;
    const folder = (
      await createCategory(owner.token, { name: 'Child', parentId: parent.id })
    ).body.data.category;

    const styled = await updateCategory(owner.token, folder.id, {
      color: '#75B798',
      icon: '🌱',
      pinned: true,
    });
    expect(styled.status).to.equal(200);
    expect(styled.body.data.category).to.include({
      name: 'Child',
      parentId: parent.id,
      color: '#75B798',
      icon: '🌱',
      pinned: true,
      favorite: false,
    });

    const favoriteOnly = await updateCategory(owner.token, folder.id, { favorite: true });
    expect(favoriteOnly.status).to.equal(200);
    expect(favoriteOnly.body.data.category).to.include({
      color: '#75B798',
      icon: '🌱',
      pinned: true,
      favorite: true,
    });

    const cleared = await updateCategory(owner.token, folder.id, { color: null, icon: null });
    expect(cleared.status).to.equal(200);
    expect(cleared.body.data.category).to.include({ color: null, icon: null, pinned: true });
  });

  it('rejects invalid folder colors/icons and enforces folder ownership', async function () {
    const folder = (await createCategory(owner.token, { name: 'Mine' })).body.data.category;

    const badColor = await updateCategory(owner.token, folder.id, { color: '#FF00FF' });
    expect(badColor.status).to.equal(400);

    const badCreate = await createCategory(owner.token, {
      name: 'Bad icon',
      icon: '<script>',
    });
    expect(badCreate.status).to.equal(400);

    const plainTextIcon = await updateCategory(owner.token, folder.id, { icon: 'briefcase!' });
    expect(plainTextIcon.status).to.equal(400);

    const namedIcon = await updateCategory(owner.token, folder.id, { icon: 'briefcase' });
    expect(namedIcon.status).to.equal(200);
    expect(namedIcon.body.data.category.icon).to.equal('briefcase');

    const emojiIcon = await updateCategory(owner.token, folder.id, { icon: '🚀' });
    expect(emojiIcon.status).to.equal(200);
    expect(emojiIcon.body.data.category.icon).to.equal('🚀');

    const badBoolean = await updateCategory(owner.token, folder.id, { pinned: 'maybe' });
    expect(badBoolean.status).to.equal(400);

    const foreign = await updateCategory(stranger.token, folder.id, { color: '#E16A3A' });
    expect(foreign.status).to.equal(404);
    expect(foreign.body.error.code).to.equal('CATEGORY_NOT_FOUND');

    const listed = await listCategories(owner.token);
    expect(listed.body.data.categories[0].color).to.equal(null);
  });

  it('colors tags on create and update, including color-only patches and clearing', async function () {
    const plain = await createTag(owner.token, { name: 'plain' });
    expect(plain.status).to.equal(201);
    expect(plain.body.data.tag).to.deep.equal({
      id: plain.body.data.tag.id,
      name: 'plain',
      noteCount: 0,
    });

    const colored = await createTag(owner.token, { name: 'urgent', color: '#E17A78' });
    expect(colored.status).to.equal(201);
    expect(colored.body.data.tag).to.include({ name: 'urgent', color: '#E17A78' });

    const recolored = await updateTag(owner.token, colored.body.data.tag.id, {
      color: '#DDAE61',
    });
    expect(recolored.status).to.equal(200);
    expect(recolored.body.data.tag).to.deep.equal({
      id: colored.body.data.tag.id,
      name: 'urgent',
      noteCount: 0,
      color: '#DDAE61',
    });

    const renamed = await updateTag(owner.token, colored.body.data.tag.id, {
      name: 'priority',
      color: '#6EA8D8',
    });
    expect(renamed.status).to.equal(200);
    expect(renamed.body.data.tag).to.include({ name: 'priority', color: '#6EA8D8' });

    const cleared = await updateTag(owner.token, colored.body.data.tag.id, { color: null });
    expect(cleared.status).to.equal(200);
    expect(cleared.body.data.tag).to.deep.equal({
      id: colored.body.data.tag.id,
      name: 'priority',
      noteCount: 0,
    });

    const listed = await listTags(owner.token);
    expect(listed.body.data.tags.map((tag) => tag.name)).to.deep.equal(['plain', 'priority']);
  });

  it('returns tag colors on note attach/fetch and rejects invalid/foreign tag color updates', async function () {
    const tag = (await createTag(owner.token, { name: 'study', color: '#9A8CE0' })).body.data.tag;
    const note = (
      await request(app)
        .post('/api/notes')
        .set(authHeader(owner.token))
        .send({ title: 'Colored tags', content: '<p>body</p>' })
    ).body.data.note;

    const attached = await request(app)
      .post(`/api/notes/${note.id}/tags`)
      .set(authHeader(owner.token))
      .send({ tagId: tag.id });
    expect(attached.status).to.equal(201);
    expect(attached.body.data.tags).to.deep.equal([
      { id: tag.id, name: 'study', color: '#9A8CE0' },
    ]);

    const fetched = await request(app)
      .get(`/api/notes/${note.id}`)
      .set(authHeader(owner.token));
    expect(fetched.body.data.note.tags).to.deep.equal([
      { id: tag.id, name: 'study', color: '#9A8CE0' },
    ]);

    const badColor = await updateTag(owner.token, tag.id, { color: 'red' });
    expect(badColor.status).to.equal(400);

    const foreign = await updateTag(stranger.token, tag.id, { color: '#E16A3A' });
    expect(foreign.status).to.equal(404);
    expect(foreign.body.error.code).to.equal('TAG_NOT_FOUND');

    const emptyPatch = await updateTag(owner.token, tag.id, {});
    expect(emptyPatch.status).to.equal(400);

    const duplicate = await createTag(owner.token, { name: 'other', color: '#4FB3A9' });
    expect(duplicate.status).to.equal(201);
    const renameClash = await updateTag(owner.token, tag.id, {
      name: 'other',
      color: '#E16A3A',
    });
    expect(renameClash.status).to.equal(409);
  });
});
