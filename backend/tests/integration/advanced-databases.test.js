import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('Phase 6.1 custom databases API', function () {
  this.timeout(30000);
  let owner;
  let stranger;

  before(async () => {
    await migrateLatest();
  });

  beforeEach(async () => {
    await truncateAll();
    owner = await createUserAndToken(app);
    stranger = await createUserAndToken(app);
  });

  after(async () => {
    await truncateAll();
  });

  const api = (method, path, token) =>
    request(app)[method](path).set(authHeader(token));

  async function createDatabase(token, payload = {}) {
    const response = await api('post', '/api/databases', token).send({
      name: 'Reading list',
      template: 'reading',
      ...payload,
    });
    expect(response.status).to.equal(201);
    return response.body.data;
  }

  it('lists templates, creates a templated database and enforces ownership', async () => {
    const templates = await api('get', '/api/databases/templates', owner.token);
    expect(templates.status).to.equal(200);
    expect(templates.body.data.templates.map((item) => item.id)).to.include('reading');

    const unauthenticated = await request(app).get('/api/databases');
    expect(unauthenticated.status).to.equal(401);

    const { database, properties } = await createDatabase(owner.token);
    expect(database.name).to.equal('Reading list');
    expect(properties.map((property) => property.type)).to.deep.equal([
      'text',
      'text',
      'status',
      'number',
      'url',
    ]);

    const list = await api('get', '/api/databases', owner.token);
    expect(list.status).to.equal(200);
    expect(list.body.data.databases).to.have.length(1);
    expect(list.body.data.databases[0]).to.include({ propertyCount: 5, rowCount: 0 });

    for (const [method, path] of [
      ['get', `/api/databases/${database.id}`],
      ['get', `/api/databases/${database.id}/rows`],
      ['get', `/api/databases/${database.id}/export`],
      ['delete', `/api/databases/${database.id}`],
    ]) {
      const denied = await api(method, path, stranger.token);
      expect(denied.status, `${method} ${path}`).to.equal(404);
    }

    const removed = await api('delete', `/api/databases/${database.id}`, owner.token);
    expect(removed.status).to.equal(200);
    expect((await api('get', '/api/databases', owner.token)).body.data.databases).to.have.length(0);
  });

  it('validates every property type, computes formulas/rollups and rejects bad rows', async () => {
    const { database, properties } = await createDatabase(owner.token, {
      name: 'Projects',
      template: 'projects',
    });
    const byName = Object.fromEntries(properties.map((property) => [property.name, property]));

    const invalidFormula = await api('post', `/api/databases/${database.id}/properties`, owner.token).send({
      name: 'Bad formula',
      type: 'formula',
      config: { expression: 'SUM(' },
    });
    expect(invalidFormula.status).to.equal(400);

    const selectProp = await api('post', `/api/databases/${database.id}/properties`, owner.token).send({
      name: 'Stage',
      type: 'select',
      config: { options: ['Lead', 'Customer'] },
    });
    expect(selectProp.status).to.equal(201);

    const multiProp = await api('post', `/api/databases/${database.id}/properties`, owner.token).send({
      name: 'Labels',
      type: 'multi_select',
      config: { options: ['Alpha', 'Beta', 'Gamma'] },
    });
    expect(multiProp.status).to.equal(201);

    const relationProp = await api('post', `/api/databases/${database.id}/properties`, owner.token).send({
      name: 'Dependencies',
      type: 'relation',
    });
    expect(relationProp.status).to.equal(201);

    const rollupProp = await api('post', `/api/databases/${database.id}/properties`, owner.token).send({
      name: 'Budget rollup',
      type: 'rollup',
      config: { relationPropertyId: relationProp.body.data.property.id, targetPropertyId: byName.Budget.id, aggregate: 'sum' },
    });
    expect(rollupProp.status).to.equal(201);

    const row1 = await api('post', `/api/databases/${database.id}/rows`, owner.token).send({
      values: {
        [byName.Name.id]: 'Alpha build',
        [byName.Status.id]: 'Active',
        [byName.Budget.id]: 1200,
        [byName['Start date'].id]: '2026-01-01',
        [byName['End date'].id]: '2026-01-11',
        [selectProp.body.data.property.id]: 'Lead',
        [multiProp.body.data.property.id]: ['Alpha', 'Beta'],
      },
    });
    expect(row1.status).to.equal(201);
    expect(row1.body.data.row.values[String(byName.Days.id)]).to.equal(10);

    const row2 = await api('post', `/api/databases/${database.id}/rows`, owner.token).send({
      values: {
        [byName.Name.id]: 'Beta launch',
        [byName.Budget.id]: 800,
        [relationProp.body.data.property.id]: [row1.body.data.row.id],
      },
    });
    expect(row2.status).to.equal(201);

    const rows = await api('get', `/api/databases/${database.id}/rows`, owner.token);
    expect(rows.status).to.equal(200);
    const computed = rows.body.data.rows.find((row) => row.id === row2.body.data.row.id);
    expect(computed.values[String(rollupProp.body.data.property.id)]).to.equal(1200);

    const badNumber = await api('post', `/api/databases/${database.id}/rows`, owner.token).send({
      values: { [byName.Name.id]: 'Broken', [byName.Budget.id]: 'not a number' },
    });
    expect(badNumber.status).to.equal(400);

    const badUrl = await createDatabase(owner.token, { name: 'Links' });
    const urlProp = badUrl.properties.find((property) => property.name === 'Link');
    const rejectedUrl = await api('post', `/api/databases/${badUrl.database.id}/rows`, owner.token).send({
      values: { [badUrl.properties[0].id]: 'Bad', [urlProp.id]: 'javascript:alert(1)' },
    });
    expect(rejectedUrl.status).to.equal(400);

    const strangerDatabase = await createDatabase(stranger.token, { name: 'Stranger DB' });
    const strangerRow = await api('post', `/api/databases/${strangerDatabase.database.id}/rows`, stranger.token).send({
      values: { [strangerDatabase.properties[0].id]: 'Private row' },
    });
    const stealRelation = await api('post', `/api/databases/${database.id}/rows`, owner.token).send({
      values: { [byName.Name.id]: 'Cross user', [relationProp.body.data.property.id]: [strangerRow.body.data.row.id] },
    });
    expect(stealRelation.status).to.equal(400);
  });

  it('filters, searches, sorts, groups and saves views', async () => {
    const { database, properties } = await createDatabase(owner.token, {
      name: 'Tasks',
      template: 'tasks',
    });
    const byName = Object.fromEntries(properties.map((property) => [property.name, property]));
    for (const [name, status, priority] of [
      ['Write tests', 'Todo', 'High'],
      ['Ship release', 'Done', 'Low'],
      ['Review PR', 'In progress', 'High'],
    ]) {
      const created = await api('post', `/api/databases/${database.id}/rows`, owner.token).send({
        values: { [byName.Name.id]: name, [byName.Status.id]: status, [byName.Priority.id]: priority },
      });
      expect(created.status).to.equal(201);
    }

    const high = await api('get', `/api/databases/${database.id}/rows`, owner.token).query({
      filters: JSON.stringify([{ propertyId: byName.Priority.id, op: 'equals', value: 'High' }]),
      sort: String(byName.Name.id),
      direction: 'desc',
    });
    expect(high.status).to.equal(200);
    expect(high.body.data.rows.map((row) => row.values[String(byName.Name.id)])).to.deep.equal([
      'Write tests',
      'Review PR',
    ]);

    const search = await api('get', `/api/databases/${database.id}/rows`, owner.token).query({ search: 'ship' });
    expect(search.body.data.rows).to.have.length(1);

    const grouped = await api('get', `/api/databases/${database.id}/rows`, owner.token).query({
      groupBy: String(byName.Status.id),
    });
    expect(grouped.body.data.groups.map((group) => group.label).sort()).to.deep.equal([
      'Done',
      'In progress',
      'Todo',
    ]);

    const view = await api('post', `/api/databases/${database.id}/views`, owner.token).send({
      name: 'High priority',
      type: 'board',
      config: {
        groupBy: String(byName.Status.id),
        filters: [{ propertyId: byName.Priority.id, op: 'equals', value: 'High' }],
      },
    });
    expect(view.status).to.equal(201);
    const viewRows = await api('get', `/api/databases/${database.id}/rows`, owner.token).query({
      viewId: view.body.data.view.id,
    });
    expect(viewRows.body.data.rows).to.have.length(2);

    const strangerView = await api('delete', `/api/databases/${database.id}/views/${view.body.data.view.id}`, stranger.token);
    expect(strangerView.status).to.equal(404);
    const removed = await api('delete', `/api/databases/${database.id}/views/${view.body.data.view.id}`, owner.token);
    expect(removed.status).to.equal(200);
  });

  it('exports CSV/JSON and imports CSV/JSON with per-row errors', async () => {
    const { database, properties } = await createDatabase(owner.token, {
      name: 'Tasks',
      template: 'tasks',
    });
    const byName = Object.fromEntries(properties.map((property) => [property.name, property]));
    await api('post', `/api/databases/${database.id}/rows`, owner.token).send({
      values: { [byName.Name.id]: 'First task', [byName.Status.id]: 'Todo', [byName.Priority.id]: 'High' },
    });

    const csv = await api('get', `/api/databases/${database.id}/export`, owner.token).query({ format: 'csv' });
    expect(csv.status).to.equal(200);
    expect(csv.headers['content-disposition']).to.include('tasks.csv');
    expect(csv.text).to.include('Name,Status,Priority,Due date,Done');
    expect(csv.text).to.include('First task,Todo,High');

    const json = await api('get', `/api/databases/${database.id}/export`, owner.token).query({ format: 'json' });
    expect(json.status).to.equal(200);
    const manifest = JSON.parse(json.text);
    expect(manifest.format).to.equal('memospace-database');
    expect(manifest.rows).to.have.length(1);

    const csvImport = await api('post', `/api/databases/${database.id}/import`, owner.token)
      .attach('file', Buffer.from('Name,Status,Priority,Owner\nSecond task,Done,High,Sam\nBad task,Unknown,Low,Pat\n'), {
        filename: 'tasks.csv',
        contentType: 'text/csv',
      });
    expect(csvImport.status).to.equal(201);
    expect(csvImport.body.data).to.include({ imported: 1, skipped: 1, format: 'csv' });
    expect(csvImport.body.data.createdProperties).to.deep.equal(['Owner']);
    expect(csvImport.body.data.errors[0].row).to.equal(3);

    const badFile = await api('post', `/api/databases/${database.id}/import`, owner.token)
      .attach('file', Buffer.from('not json', 'utf8'), { filename: 'bad.json', contentType: 'application/json' });
    expect(badFile.status).to.equal(400);

    const empty = await request(app).post(`/api/databases/${database.id}/import`).set(authHeader(owner.token));
    expect(empty.status).to.equal(400);
  });
});
