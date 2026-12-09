import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { migrateLatest } from '../helpers/db.js';

describe('health endpoint', function () {
  before(async function () {
    await migrateLatest();
  });

  it('reports ok with the database up', async function () {
    const response = await request(app).get('/health');

    expect(response.status).to.equal(200);
    expect(response.body.success).to.equal(true);
    expect(response.body.data.database).to.equal('up');
  });

  it('returns a JSON envelope for unknown routes', async function () {
    const response = await request(app).get('/no-such-route');

    expect(response.status).to.equal(404);
    expect(response.body.success).to.equal(false);
    expect(response.body.error.code).to.equal('NOT_FOUND');
  });
});
