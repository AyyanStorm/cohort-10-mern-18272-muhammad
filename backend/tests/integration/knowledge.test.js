import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('knowledge foundation', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('detects bidirectional links and backlinks from note content', async function () {
    const { token } = await createUserAndToken(app);
    const alpha = (await request(app).post('/api/notes').set(authHeader(token)).send({ title: 'Alpha', content: '<p>Root note</p>' })).body.data.note;
    const beta = (await request(app).post('/api/notes').set(authHeader(token)).send({ title: 'Beta', content: '<p>See [[Alpha]] and [[Missing]]</p>' })).body.data.note;
    expect(alpha).to.have.property('note_type', 'note');

    const links = await request(app).get(`/api/knowledge/notes/${beta.id}/links`).set(authHeader(token));
    expect(links.status).to.equal(200);
    expect(links.body.data.outgoing.map((item) => item.id)).to.include(alpha.id);
    expect(links.body.data.outgoing.map((item) => item.title)).not.to.include('Missing');

    const back = await request(app).get(`/api/knowledge/notes/${alpha.id}/links`).set(authHeader(token));
    expect(back.body.data.backlinks.map((item) => item.id)).to.include(beta.id);

    await request(app).put(`/api/notes/${beta.id}`).set(authHeader(token)).send({ content: '<p>Now points to [[Alpha]] again</p>' }).expect(200);
    const again = await request(app).get(`/api/knowledge/notes/${alpha.id}/links`).set(authHeader(token));
    expect(again.body.data.backlinks.map((item) => item.id)).to.include(beta.id);
  });

  it('creates daily/weekly/monthly notes idempotently and wiki pages', async function () {
    const { token } = await createUserAndToken(app);
    const daily = await request(app).post('/api/knowledge/periodic').set(authHeader(token)).send({ period: 'daily', date: '2026-12-20' });
    expect(daily.status).to.equal(201);
    expect(daily.body.data.note).to.include({ note_type: 'daily', note_date: '2026-12-20' });
    expect(daily.body.data.note.title).to.include('2026-12-20');
    const same = await request(app).post('/api/knowledge/periodic').set(authHeader(token)).send({ period: 'daily', date: '2026-12-20' });
    expect(same.status).to.equal(200);
    expect(same.body.data.note.id).to.equal(daily.body.data.note.id);

    const wiki = await request(app).post('/api/knowledge/wiki').set(authHeader(token)).send({ title: 'Zettelkasten', content: '<p>Atomic notes</p>' });
    expect(wiki.status).to.equal(201);
    expect(wiki.body.data.note).to.include({ note_type: 'wiki', title: 'Zettelkasten' });
    const list = await request(app).get('/api/knowledge/wiki').set(authHeader(token));
    expect(list.body.data.notes.map((item) => item.title)).to.include('Zettelkasten');
    const invalid = await request(app).post('/api/knowledge/periodic').set(authHeader(token)).send({ period: 'yearly' });
    expect(invalid.status).to.equal(400);
  });

  it('stores custom properties and knowledge collections with owner isolation', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);
    const note = (await request(app).post('/api/notes').set(authHeader(owner.token)).send({ title: 'Literature note', content: '<p>Quotes</p>' })).body.data.note;

    const set = await request(app)
      .put(`/api/knowledge/notes/${note.id}/properties`)
      .set(authHeader(owner.token))
      .send({ properties: [{ key: 'author', value: 'Luhmann', type: 'text' }, { key: 'rating', value: '5', type: 'number' }] });
    expect(set.status).to.equal(200);
    expect(set.body.data.properties.map((item) => item.key)).to.deep.equal(['author', 'rating']);
    expect((await request(app).get(`/api/knowledge/notes/${note.id}/properties`).set(authHeader(other.token))).status).to.equal(404);
    const invalid = await request(app)
      .put(`/api/knowledge/notes/${note.id}/properties`)
      .set(authHeader(owner.token))
      .send({ properties: [{ key: 'author', value: 'x', type: 'weird' }] });
    expect(invalid.status).to.equal(400);

    await request(app).post('/api/knowledge/wiki').set(authHeader(owner.token)).send({ title: 'Wiki page', content: '<p>Body</p>' }).expect(201);
    const collection = await request(app)
      .post('/api/knowledge/collections')
      .set(authHeader(owner.token))
      .send({ name: 'Wiki pages', filter: { note_type: 'wiki' } });
    expect(collection.status).to.equal(201);
    const collectionId = collection.body.data.collection.id;
    const resolved = await request(app).get(`/api/knowledge/collections/${collectionId}/notes`).set(authHeader(owner.token));
    expect(resolved.body.data.notes.map((item) => item.title)).to.include('Wiki page');
    expect((await request(app).get(`/api/knowledge/collections/${collectionId}/notes`).set(authHeader(other.token))).status).to.equal(404);
    await request(app).delete(`/api/knowledge/collections/${collectionId}`).set(authHeader(owner.token)).expect(200);
  });
});
