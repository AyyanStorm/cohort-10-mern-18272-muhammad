import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function headers(token, workspaceId) {
  const value = { ...authHeader(token) };
  if (workspaceId !== undefined && workspaceId !== null) {
    value['X-Workspace-Id'] = String(workspaceId);
  }
  return value;
}

async function post(token, path, body, workspaceId) {
  return request(app).post(path).set(headers(token, workspaceId)).send(body);
}

async function get(token, path, workspaceId) {
  return request(app).get(path).set(headers(token, workspaceId));
}

async function patch(token, path, body, workspaceId) {
  return request(app).patch(path).set(headers(token, workspaceId)).send(body);
}

async function del(token, path, workspaceId) {
  return request(app).delete(path).set(headers(token, workspaceId));
}

describe('workspaces', function () {
  this.timeout(30000);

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

  it('creates a default personal workspace and manages workspaces', async function () {
    const initial = await get(owner.token, '/api/workspaces');
    expect(initial.status).to.equal(200);
    expect(initial.body.data.workspaces).to.have.length(1);
    const personal = initial.body.data.workspaces[0];
    expect(personal).to.include({ name: 'Personal', type: 'personal', isDefault: true, role: 'owner' });
    expect(initial.body.data.defaultWorkspaceId).to.equal(personal.id);

    const created = await post(owner.token, '/api/workspaces', {
      name: 'Client Work',
      type: 'professional',
    });
    expect(created.status).to.equal(201);
    const work = created.body.data.workspace;
    expect(work).to.include({ name: 'Client Work', type: 'professional', isDefault: false });
    expect(work.id).to.not.equal(personal.id);

    const duplicate = await post(owner.token, '/api/workspaces', {
      name: 'client work',
      type: 'personal',
    });
    expect(duplicate.status).to.equal(409);
    expect(duplicate.body.error.code).to.equal('WORKSPACE_NAME_TAKEN');

    const renamed = await patch(owner.token, `/api/workspaces/${work.id}`, { name: 'Studio' });
    expect(renamed.status).to.equal(200);
    expect(renamed.body.data.workspace.name).to.equal('Studio');

    const invalidHeader = await get(owner.token, '/api/notes', 'abc');
    expect(invalidHeader.status).to.equal(400);
    expect(invalidHeader.body.error.code).to.equal('INVALID_WORKSPACE_ID');

    const missingHeader = await get(owner.token, '/api/notes', 999999);
    expect(missingHeader.status).to.equal(404);
    expect(missingHeader.body.error.code).to.equal('WORKSPACE_NOT_FOUND');

    const foreign = await get(stranger.token, '/api/notes', work.id);
    expect(foreign.status).to.equal(404);
    expect(foreign.body.error.code).to.equal('WORKSPACE_NOT_FOUND');

    const strangerRename = await patch(stranger.token, `/api/workspaces/${work.id}`, { name: 'Mine' });
    expect(strangerRename.status).to.equal(404);

    const deleteDefault = await del(owner.token, `/api/workspaces/${personal.id}`);
    expect(deleteDefault.status).to.equal(400);
    expect(deleteDefault.body.error.code).to.equal('WORKSPACE_DEFAULT');

    const deleted = await del(owner.token, `/api/workspaces/${work.id}`);
    expect(deleted.status).to.equal(204);
    const after = await get(owner.token, '/api/workspaces');
    expect(after.body.data.workspaces.map((item) => item.id)).to.deep.equal([personal.id]);

    const unreachable = await get(owner.token, '/api/notes', work.id);
    expect(unreachable.status).to.equal(404);
  });

  it('isolates notes, folders, tags, tasks, events, inbox, goals, templates and searches per workspace', async function () {
    const personal = (await get(owner.token, '/api/workspaces')).body.data.defaultWorkspaceId;
    const work = (await post(owner.token, '/api/workspaces', { name: 'Work', type: 'professional' }))
      .body.data.workspace.id;

    const note = (await post(owner.token, '/api/notes', { title: 'Personal note', content: '<p>a</p>' })).body.data.note;
    const folder = (await post(owner.token, '/api/categories', { name: 'Shared', color: '#E16A3A' })).body.data.category;
    const tag = (await post(owner.token, '/api/tags', { name: 'shared' })).body.data.tag;
    const task = (await post(owner.token, '/api/tasks', { title: 'Personal task' })).body.data.task;
    const event = (
      await post(owner.token, '/api/events', {
        title: 'Personal event',
        start_at: '2026-12-21T09:00:00.000Z',
        end_at: '2026-12-21T10:00:00.000Z',
      })
    ).body.data.event;
    const inboxItem = (
      await post(owner.token, '/api/inbox', { type: 'idea', title: 'Personal idea', content: 'Later' })
    ).body.data.item;
    const goal = (
      await post(owner.token, '/api/goals', { title: 'Personal goal', goalDate: '2026-12-20' })
    ).body.data.goal;
    const template = (
      await post(owner.token, '/api/templates', { name: 'Personal template', title: 'T', content: '<p>x</p>' })
    ).body.data.template;
    const saved = (
      await post(owner.token, '/api/searches', { name: 'Personal search', query: 'alpha', filters: {} })
    ).body.data.savedSearch;

    expect(personal).to.be.a('number');

    const lists = await Promise.all([
      get(owner.token, '/api/notes', work),
      get(owner.token, '/api/tasks', work),
      get(owner.token, '/api/categories', work),
      get(owner.token, '/api/tags', work),
      get(owner.token, '/api/events', work),
      get(owner.token, '/api/inbox?status=all', work),
      get(owner.token, '/api/goals?date=2026-12-20', work),
      get(owner.token, '/api/templates', work),
      get(owner.token, '/api/searches', work),
    ]);
    expect(lists[0].body.data.notes).to.have.length(0);
    expect(lists[1].body.data.tasks).to.have.length(0);
    expect(lists[2].body.data.categories).to.have.length(0);
    expect(lists[3].body.data.tags).to.have.length(0);
    expect(lists[4].body.data.events).to.have.length(0);
    expect(lists[5].body.data.items).to.have.length(0);
    expect(lists[6].body.data.goals).to.have.length(0);
    expect(lists[7].body.data.templates).to.have.length(0);
    expect(lists[8].body.data.savedSearches).to.have.length(0);

    expect((await get(owner.token, `/api/notes/${note.id}`, work)).status).to.equal(404);
    expect((await request(app).put(`/api/notes/${note.id}`).set(headers(owner.token, work)).send({ title: 'x' })).status).to.equal(404);
    expect((await request(app).patch(`/api/tasks/${task.id}`).set(headers(owner.token, work)).send({ title: 'x' })).status).to.equal(404);
    expect((await request(app).patch(`/api/categories/${folder.id}`).set(headers(owner.token, work)).send({ name: 'x' })).status).to.equal(404);
    expect((await request(app).patch(`/api/tags/${tag.id}`).set(headers(owner.token, work)).send({ name: 'x' })).status).to.equal(404);
    expect((await request(app).patch(`/api/events/${event.id}`).set(headers(owner.token, work)).send({ title: 'x' })).status).to.equal(404);
    expect((await request(app).patch(`/api/inbox/${inboxItem.id}`).set(headers(owner.token, work)).send({ title: 'x' })).status).to.equal(404);
    expect((await request(app).patch(`/api/goals/${goal.id}`).set(headers(owner.token, work)).send({ title: 'x' })).status).to.equal(404);
    expect((await request(app).put(`/api/templates/${template.id}`).set(headers(owner.token, work)).send({ name: 'x' })).status).to.equal(404);
    expect((await request(app).patch(`/api/searches/${saved.id}`).set(headers(owner.token, work)).send({ name: 'x' })).status).to.equal(404);

    // The same folder and tag names can exist in both workspaces independently.
    const workFolder = await post(owner.token, '/api/categories', { name: 'Shared' }, work);
    expect(workFolder.status).to.equal(201);
    const workTag = await post(owner.token, '/api/tags', { name: 'shared' }, work);
    expect(workTag.status).to.equal(201);
    const workNote = await post(owner.token, '/api/notes', { title: 'Work note', content: '<p>b</p>' }, work);
    expect(workNote.status).to.equal(201);

    const workNotes = await get(owner.token, '/api/notes', work);
    expect(workNotes.body.data.notes.map((item) => item.title)).to.deep.equal(['Work note']);
    expect((await get(owner.token, `/api/notes/${note.id}`)).body.data.note.title).to.equal('Personal note');
    expect((await get(owner.token, `/api/notes/${workNote.body.data.note.id}`)).status).to.equal(404);

    const counts = await get(owner.token, '/api/notes/counts', work);
    expect(counts.body.data.counts.all).to.equal(1);
    const personalCounts = await get(owner.token, '/api/notes/counts');
    expect(personalCounts.body.data.counts.all).to.equal(1);
  });

  it('deletes a non-default workspace and its data without touching the default workspace', async function () {
    const personal = (await get(owner.token, '/api/workspaces')).body.data.defaultWorkspaceId;
    const work = (await post(owner.token, '/api/workspaces', { name: 'Temp', type: 'professional' }))
      .body.data.workspace.id;

    const keep = (await post(owner.token, '/api/notes', { title: 'Keep me', content: '<p>keep</p>' })).body.data.note;
    const dropNote = (await post(owner.token, '/api/notes', { title: 'Drop me', content: '<p>drop</p>' }, work)).body.data.note;
    const dropTask = (await post(owner.token, '/api/tasks', { title: 'Drop task' }, work)).body.data.task;
    const dropFolder = (await post(owner.token, '/api/categories', { name: 'Temp folder' }, work)).body.data.category;

    const removed = await del(owner.token, `/api/workspaces/${work}`);
    expect(removed.status).to.equal(204);

    expect(await db('workspaces').where({ id: work })).to.have.length(0);
    expect(await db('notes').where({ id: dropNote.id })).to.have.length(0);
    expect(await db('tasks').where({ id: dropTask.id })).to.have.length(0);
    expect(await db('folders').where({ id: dropFolder.id })).to.have.length(0);
    expect(await db('notes').where({ id: keep.id, workspace_id: personal })).to.have.length(1);
    expect(await db('workspaces').where({ id: personal })).to.have.length(1);
  });
});
