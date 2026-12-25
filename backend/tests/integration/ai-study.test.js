import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import { db } from '../../src/config/db.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function createNote(token, body) {
  return request(app).post('/api/notes').set(authHeader(token)).send(body);
}

describe('AI study and planning (P4.5)', function () {
  this.timeout(40000);

  let owner;
  let other;
  let studyNote;
  let lockedNote;
  let originalEnabled;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    originalEnabled = env.ai.enabled;
    env.ai.enabled = true;
    owner = await createUserAndToken(app);
    other = await createUserAndToken(app);
    studyNote = (
      await createNote(owner.token, {
        title: 'HTTP caching basics',
        content:
          '<p>HTTP caching stores responses close to the client. A cache hit avoids a full network request. The Cache-Control header controls freshness and revalidation. Revalidation checks whether a cached response is still valid.</p>',
      })
    ).body.data.note;
    lockedNote = (
      await createNote(owner.token, {
        title: 'Locked study notes',
        content: '<p>Secret locked study content that must never be generated.</p>',
      })
    ).body.data.note;
    await db('notes').where({ id: lockedNote.id }).update({ lock_password_hash: 'hashed-lock' });
  });

  afterEach(function () {
    env.ai.enabled = originalEnabled;
  });

  it('generates flashcards, quiz, study guide and mindmap without saving', async function () {
    const before = await db('study_items').where({ user_id: owner.user.id }).count({ total: 'id' });
    const response = await request(app)
      .post('/api/ai/study/generate')
      .set(authHeader(owner.token))
      .send({ noteId: studyNote.id });

    expect(response.status).to.equal(200);
    const data = response.body.data;
    expect(data.flashcards.length).to.be.greaterThan(0);
    expect(data.flashcards[0]).to.have.keys('front', 'back');
    expect(data.quiz.length).to.be.greaterThan(0);
    for (const item of data.quiz) {
      expect(item.options.length).to.be.at.least(2);
      expect(item.answerIndex).to.be.within(0, item.options.length - 1);
    }
    expect(data.studyGuide.sections.length).to.be.greaterThan(1);
    expect(data.mindmap.nodes.length).to.be.greaterThan(1);
    expect(data.mindmap.edges.length).to.be.greaterThan(0);
    expect(data.source.id).to.equal(studyNote.id);
    expect(data.notice).to.include('Nothing is saved');
    const after = await db('study_items').where({ user_id: owner.user.id }).count({ total: 'id' });
    expect(Number(after[0].total)).to.equal(Number(before[0].total));
  });

  it('saves, lists and deletes study items with strict ownership', async function () {
    const created = await request(app)
      .post('/api/ai/study/items')
      .set(authHeader(owner.token))
      .send({
        noteId: studyNote.id,
        title: 'HTTP caching flashcards',
        kind: 'flashcards',
        data: { flashcards: [{ front: 'What is a cache hit?', back: 'A response served from cache.' }] },
      });
    expect(created.status).to.equal(201);
    expect(created.body.data.kind).to.equal('flashcards');
    expect(created.body.data.noteId).to.equal(studyNote.id);

    const list = await request(app).get('/api/ai/study/items').set(authHeader(owner.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.items).to.have.length(1);
    expect(list.body.data.items[0].data.flashcards[0].front).to.include('cache hit');

    const otherList = await request(app).get('/api/ai/study/items').set(authHeader(other.token));
    expect(otherList.body.data.items).to.have.length(0);

    const foreignDelete = await request(app)
      .delete(`/api/ai/study/items/${created.body.data.id}`)
      .set(authHeader(other.token));
    expect(foreignDelete.status).to.equal(404);

    const foreignSave = await request(app)
      .post('/api/ai/study/items')
      .set(authHeader(other.token))
      .send({ noteId: studyNote.id, title: 'Stolen', kind: 'flashcards', data: { flashcards: [] } });
    expect(foreignSave.status).to.equal(404);

    const lockedSave = await request(app)
      .post('/api/ai/study/items')
      .set(authHeader(owner.token))
      .send({ noteId: lockedNote.id, title: 'Locked', kind: 'quiz', data: { quiz: [] } });
    expect(lockedSave.status).to.equal(403);

    const removed = await request(app)
      .delete(`/api/ai/study/items/${created.body.data.id}`)
      .set(authHeader(owner.token));
    expect(removed.status).to.equal(204);
    const remaining = await db('study_items').where({ user_id: owner.user.id });
    expect(remaining).to.have.length(0);
  });

  it('builds a daily plan and task priorities from owned data without changing records', async function () {
    const today = new Date();
    const isoDay = (offsetDays = 0) =>
      new Date(today.getTime() + offsetDays * 86400000).toISOString().slice(0, 10);
    const day = isoDay();
    await db('tasks').insert([
      { user_id: owner.user.id, title: 'Overdue high report', status: 'pending', priority: 'high', due_date: isoDay(-2) },
      { user_id: owner.user.id, title: 'Urgent launch task', status: 'pending', priority: 'urgent', due_date: day },
      { user_id: owner.user.id, title: 'Low someday idea', status: 'pending', priority: 'low', due_date: null },
      { user_id: owner.user.id, title: 'Completed task', status: 'completed', priority: 'urgent', due_date: day },
    ]);
    await db('tasks').insert({ user_id: other.user.id, title: 'Other user task', status: 'pending', priority: 'urgent', due_date: day });
    await db('events').insert({
      user_id: owner.user.id,
      title: 'Team standup',
      start_at: `${day} 09:00:00`,
      end_at: `${day} 09:30:00`,
      all_day: false,
    });
    await db('daily_goals').insert({
      user_id: owner.user.id,
      goal_date: day,
      title: 'Ship AI study set',
      completed: false,
    });

    const plan = await request(app)
      .post('/api/ai/plan/day')
      .set(authHeader(owner.token))
      .send({ date: day });
    expect(plan.status).to.equal(200);
    expect(plan.body.data.date).to.equal(day);
    expect(plan.body.data.priorities.length).to.be.greaterThan(0);
    expect(plan.body.data.priorities[0].title).to.equal('Overdue high report');
    expect(plan.body.data.priorities.every((item) => item.title !== 'Other user task')).to.equal(true);
    expect(plan.body.data.blocks.some((block) => block.kind === 'event' && block.title === 'Team standup')).to.equal(true);
    expect(plan.body.data.goals.some((goal) => goal.title === 'Ship AI study set')).to.equal(true);
    expect(plan.body.data.notice).to.include('suggestion only');

    const tasksAfter = await db('tasks').where({ user_id: owner.user.id }).orderBy('id');
    expect(tasksAfter[0].title).to.equal('Overdue high report');

    const priorities = await request(app)
      .post('/api/ai/plan/tasks')
      .set(authHeader(owner.token))
      .send({});
    expect(priorities.status).to.equal(200);
    expect(priorities.body.data.items.length).to.equal(3);
    expect(priorities.body.data.items[0].title).to.equal('Overdue high report');
    expect(priorities.body.data.items.every((item) => item.title !== 'Completed task')).to.equal(true);
  });

  it('summarises owned projects with status stats and hides other users projects', async function () {
    const projectResponse = await request(app)
      .post('/api/projects')
      .set(authHeader(owner.token))
      .send({ name: 'MemoSpace 2.0 Launch', description: 'Launch planning' });
    expect([200, 201]).to.include(projectResponse.status);
    const project = projectResponse.body.data.project ?? projectResponse.body.data;
    expect(project.id).to.be.a('number');

    await db('tasks').insert([
      { user_id: owner.user.id, title: 'Write launch post', status: 'completed', priority: 'high', project_id: project.id },
      { user_id: owner.user.id, title: 'Fix onboarding bug', status: 'pending', priority: 'urgent', project_id: project.id },
    ]);

    const summary = await request(app)
      .post(`/api/ai/projects/${project.id}/summary`)
      .set(authHeader(owner.token))
      .send({});
    expect(summary.status).to.equal(200);
    expect(summary.body.data.title).to.equal('MemoSpace 2.0 Launch');
    expect(summary.body.data.summary).to.include('MemoSpace 2.0 Launch');
    expect(summary.body.data.stats.total).to.equal(2);
    expect(summary.body.data.stats.done).to.equal(1);
    expect(summary.body.data.stats.active).to.equal(1);
    expect(summary.body.data.stats.progress).to.equal(50);
    expect(summary.body.data.notice).to.include('nothing is modified');

    const foreign = await request(app)
      .post(`/api/ai/projects/${project.id}/summary`)
      .set(authHeader(other.token))
      .send({});
    expect(foreign.status).to.equal(404);
  });

  it('validates locked notes, missing sources and payloads', async function () {
    const locked = await request(app)
      .post('/api/ai/study/generate')
      .set(authHeader(owner.token))
      .send({ noteId: lockedNote.id });
    expect(locked.status).to.equal(403);
    expect(locked.body.error.code).to.equal('NOTE_LOCKED');

    const missing = await request(app)
      .post('/api/ai/study/generate')
      .set(authHeader(owner.token))
      .send({});
    expect(missing.status).to.equal(400);

    const badKind = await request(app)
      .post('/api/ai/study/items')
      .set(authHeader(owner.token))
      .send({ title: 'Bad', kind: 'video', data: {} });
    expect(badKind.status).to.equal(400);

    const anonymous = await request(app).post('/api/ai/plan/tasks').send({});
    expect(anonymous.status).to.equal(401);
  });
});
