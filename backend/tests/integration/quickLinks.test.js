import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('quick links', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  it('creates, lists, updates and deletes quick links for its owner only', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);

    const created = await request(app)
      .post('/api/quick-links')
      .set(authHeader(owner.token))
      .send({ label: 'Docs', url: 'https://example.com/docs' });
    expect(created.status).to.equal(201);
    expect(created.body.data.quickLink).to.include({
      label: 'Docs',
      url: 'https://example.com/docs',
    });

    const id = created.body.data.quickLink.id;
    await request(app).post('/api/quick-links').set(authHeader(other.token)).send({
      label: 'Other',
      url: 'https://example.org',
    });

    const listed = await request(app).get('/api/quick-links').set(authHeader(owner.token));
    expect(listed.status).to.equal(200);
    expect(listed.body.data.quickLinks).to.have.length(1);
    expect(listed.body.data.quickLinks[0].label).to.equal('Docs');

    const updated = await request(app)
      .patch(`/api/quick-links/${id}`)
      .set(authHeader(owner.token))
      .send({ label: 'Handbook', url: 'https://example.com/handbook' });
    expect(updated.status).to.equal(200);
    expect(updated.body.data.quickLink.label).to.equal('Handbook');

    const foreignUpdate = await request(app)
      .patch(`/api/quick-links/${id}`)
      .set(authHeader(other.token))
      .send({ label: 'Hijack' });
    expect(foreignUpdate.status).to.equal(404);

    const removed = await request(app)
      .delete(`/api/quick-links/${id}`)
      .set(authHeader(owner.token));
    expect(removed.status).to.equal(200);
    const afterDelete = await request(app).get('/api/quick-links').set(authHeader(owner.token));
    expect(afterDelete.body.data.quickLinks).to.have.length(0);
  });

  it('rejects invalid URLs and labels', async function () {
    const owner = await createUserAndToken(app);
    const invalidUrl = await request(app)
      .post('/api/quick-links')
      .set(authHeader(owner.token))
      .send({ label: 'Bad', url: 'javascript:alert(1)' });
    expect(invalidUrl.status).to.equal(400);
    expect(invalidUrl.body.error.code).to.equal('VALIDATION_ERROR');

    const blankLabel = await request(app)
      .post('/api/quick-links')
      .set(authHeader(owner.token))
      .send({ label: '   ', url: 'https://example.com' });
    expect(blankLabel.status).to.equal(400);
  });
});
