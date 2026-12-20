import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('knowledge graph and canvas', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('returns graph nodes and edges with type filtering and links notes to projects/tasks', async function () {
    const { token } = await createUserAndToken(app);
    const alpha = (await request(app).post('/api/notes').set(authHeader(token)).send({ title: 'Alpha', content: '<p>a</p>' })).body.data.note;
    await request(app).post('/api/notes').set(authHeader(token)).send({ title: 'Beta', content: '<p>[[Alpha]]</p>' }).expect(201);
    const wiki = await request(app).post('/api/knowledge/wiki').set(authHeader(token)).send({ title: 'Wiki page', content: '<p>b</p>' });
    const project = (await request(app).post('/api/projects').set(authHeader(token)).send({ name: 'Graph project' })).body.data.project;

    const graph = await request(app).get('/api/knowledge/graph').set(authHeader(token));
    expect(graph.status).to.equal(200);
    expect(graph.body.data.nodes.map((node) => node.title)).to.include.members(['Alpha', 'Beta', 'Wiki page']);
    expect(graph.body.data.edges).to.have.length(1);
    const filtered = await request(app).get('/api/knowledge/graph?type=wiki').set(authHeader(token));
    expect(filtered.body.data.nodes.map((node) => node.id)).to.deep.equal([wiki.body.data.note.id]);

    const linked = await request(app).post(`/api/knowledge/notes/${alpha.id}/links/entity`).set(authHeader(token)).send({ target_type: 'project', target_id: project.id });
    expect(linked.status).to.equal(201);
    const links = await request(app).get(`/api/knowledge/notes/${alpha.id}/links`).set(authHeader(token));
    expect(links.body.data.entityLinks[0]).to.include({ target_type: 'project', target_id: project.id });
    await request(app).delete(`/api/knowledge/notes/${alpha.id}/links/entity/${linked.body.data.link.id}`).set(authHeader(token)).expect(200);
  });

  it('creates, edits and isolates mind-map canvases', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);
    const created = await request(app).post('/api/canvases').set(authHeader(owner.token)).send({ name: 'Ideas', template: 'mindmap' });
    expect(created.status).to.equal(201);
    const canvas = created.body.data.canvas;
    expect(canvas.data.nodes).to.have.length(4);
    expect(canvas.data.edges).to.have.length(3);

    const updated = await request(app)
      .patch(`/api/canvases/${canvas.id}`)
      .set(authHeader(owner.token))
      .send({ data: { nodes: [{ id: 'n1', text: 'Center', x: 10, y: 20 }], edges: [] } });
    expect(updated.status).to.equal(200);
    expect(updated.body.data.canvas.data.nodes[0].text).to.equal('Center');

    const list = await request(app).get('/api/canvases').set(authHeader(owner.token));
    expect(list.body.data.canvases.map((item) => item.id)).to.include(canvas.id);
    expect((await request(app).get(`/api/canvases/${canvas.id}`).set(authHeader(other.token))).status).to.equal(404);
    expect((await request(app).patch(`/api/canvases/${canvas.id}`).set(authHeader(other.token)).send({ name: 'Hijack' })).status).to.equal(404);
    await request(app).delete(`/api/canvases/${canvas.id}`).set(authHeader(owner.token)).expect(200);
  });
});
