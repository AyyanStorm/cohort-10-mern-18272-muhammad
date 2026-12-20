import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('notebook covers', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  it('persists, changes and clears an allow-listed folder cover', async function () {
    const owner = await createUserAndToken(app);

    const created = await request(app)
      .post('/api/categories')
      .set(authHeader(owner.token))
      .send({ name: 'Research', cover: 'teal' });
    expect(created.status).to.equal(201);
    expect(created.body.data.category.cover).to.equal('teal');

    const updated = await request(app)
      .patch(`/api/categories/${created.body.data.category.id}`)
      .set(authHeader(owner.token))
      .send({ cover: 'rose' });
    expect(updated.status).to.equal(200);
    expect(updated.body.data.category.cover).to.equal('rose');

    const listed = await request(app).get('/api/categories').set(authHeader(owner.token));
    expect(listed.body.data.categories[0].cover).to.equal('rose');

    const cleared = await request(app)
      .patch(`/api/categories/${created.body.data.category.id}`)
      .set(authHeader(owner.token))
      .send({ cover: null });
    expect(cleared.status).to.equal(200);
    expect(cleared.body.data.category.cover).to.equal(null);
  });

  it('rejects covers outside the allow-list', async function () {
    const owner = await createUserAndToken(app);
    const response = await request(app)
      .post('/api/categories')
      .set(authHeader(owner.token))
      .send({ name: 'Bad cover', cover: 'neon-liberace' });
    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('VALIDATION_ERROR');
  });
});
