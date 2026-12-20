import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function createTag(token, body) {
  return request(app).post('/api/tags').set(authHeader(token)).send(body);
}

describe('nested tags', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  it('creates a tag hierarchy and returns parentId on nested tags', async function () {
    const owner = await createUserAndToken(app);
    const work = (await createTag(owner.token, { name: 'work' })).body.data.tag;
    const project = (
      await createTag(owner.token, { name: 'project', parentId: work.id })
    ).body.data.tag;
    const phase = (
      await createTag(owner.token, { name: 'phase-1', parentId: project.id })
    ).body.data.tag;

    expect(project.parentId).to.equal(work.id);
    expect(phase.parentId).to.equal(project.id);

    const listed = await request(app).get('/api/tags').set(authHeader(owner.token));
    expect(listed.status).to.equal(200);
    const byId = Object.fromEntries(listed.body.data.tags.map((tag) => [tag.id, tag]));
    expect(byId[work.id]).to.not.have.property('parentId');
    expect(byId[project.id].parentId).to.equal(work.id);
    expect(byId[phase.id].parentId).to.equal(project.id);
  });

  it('moves a tag and rejects cycles, missing parents and cross-user parents', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);
    const parent = (await createTag(owner.token, { name: 'parent' })).body.data.tag;
    const child = (
      await createTag(owner.token, { name: 'child', parentId: parent.id })
    ).body.data.tag;
    const foreign = (await createTag(other.token, { name: 'foreign' })).body.data.tag;

    const cycle = await request(app)
      .patch(`/api/tags/${parent.id}`)
      .set(authHeader(owner.token))
      .send({ parentId: child.id });
    expect(cycle.status).to.equal(400);
    expect(cycle.body.error.code).to.equal('TAG_CYCLE');

    const moved = await request(app)
      .patch(`/api/tags/${child.id}`)
      .set(authHeader(owner.token))
      .send({ parentId: null });
    expect(moved.status).to.equal(200);
    expect(moved.body.data.tag).to.not.have.property('parentId');

    const missing = await request(app)
      .patch(`/api/tags/${child.id}`)
      .set(authHeader(owner.token))
      .send({ parentId: 99999 });
    expect(missing.status).to.equal(404);

    const foreignParent = await request(app)
      .patch(`/api/tags/${child.id}`)
      .set(authHeader(owner.token))
      .send({ parentId: foreign.id });
    expect(foreignParent.status).to.equal(404);
  });

  it('keeps children as top-level tags when a parent is deleted', async function () {
    const owner = await createUserAndToken(app);
    const parent = (await createTag(owner.token, { name: 'parent' })).body.data.tag;
    const child = (
      await createTag(owner.token, { name: 'child', parentId: parent.id })
    ).body.data.tag;

    await request(app).delete(`/api/tags/${parent.id}`).set(authHeader(owner.token)).expect(200);
    const listed = await request(app).get('/api/tags').set(authHeader(owner.token));
    expect(listed.body.data.tags).to.have.length(1);
    expect(listed.body.data.tags[0]).to.include({ id: child.id, name: 'child', noteCount: 0 });
    expect(listed.body.data.tags[0]).to.not.have.property('parentId');
  });
});
