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

describe('AI extraction and meetings (P4.4)', function () {
  this.timeout(40000);

  let owner;
  let other;
  let meetingNote;
  let lockedNote;
  let transcript;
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
    meetingNote = (
      await createNote(owner.token, {
        title: 'Weekly sync',
        content:
          '<p>Attendees: Ali, Sara</p><p>- [ ] Send the launch email by 2026-12-24</p><p>TODO: Fix urgent login bug</p><p>We decided to keep the current plan.</p>',
      })
    ).body.data.note;
    lockedNote = (
      await createNote(owner.token, {
        title: 'Locked notes',
        content: '<p>TODO: secret locked action</p>',
      })
    ).body.data.note;
    await db('notes').where({ id: lockedNote.id }).update({ lock_password_hash: 'hashed-lock' });
    const [transcriptId] = await db('transcripts').insert({
      user_id: owner.user.id,
      note_id: meetingNote.id,
      title: 'Client call recording',
      status: 'ready',
      content:
        'Attendees: Ali, Sara. Ali said we need to send the proposal by Friday. We decided to use the enterprise plan. Sara will follow up with pricing.',
      segments_json: JSON.stringify([
        { speaker: 'Ali', start: 0, end: 2, text: 'We need to send the proposal by Friday.' },
        { speaker: 'Sara', start: 2, end: 4, text: 'I will follow up with pricing.' },
      ]),
    });
    transcript = { id: transcriptId };
  });

  afterEach(function () {
    env.ai.enabled = originalEnabled;
  });

  it('extracts tasks as suggestions without creating anything automatically', async function () {
    const response = await request(app)
      .post('/api/ai/extract/tasks')
      .set(authHeader(owner.token))
      .send({ noteId: meetingNote.id });
    expect(response.status).to.equal(200);
    const titles = response.body.data.items.map((item) => item.title);
    expect(titles.some((title) => /launch email/i.test(title))).to.equal(true);
    expect(titles.some((title) => /login bug/i.test(title))).to.equal(true);
    const urgent = response.body.data.items.find((item) => /login bug/i.test(item.title));
    expect(urgent.priority).to.equal('urgent');
    expect(response.body.data.notice).to.include('Nothing is added');
    const tasks = await db('tasks').where({ user_id: owner.user.id });
    expect(tasks).to.have.length(0);
  });

  it('applies extracted tasks to tasks or inbox on request and links the source note', async function () {
    const applyTasks = await request(app)
      .post('/api/ai/extract/tasks/apply')
      .set(authHeader(owner.token))
      .send({
        destination: 'tasks',
        noteId: meetingNote.id,
        items: [
          { title: 'Send the launch email', priority: 'high', dueDate: '2026-12-24' },
          { title: 'Fix urgent login bug', priority: 'urgent' },
        ],
      });
    expect(applyTasks.status).to.equal(201);
    expect(applyTasks.body.data.count).to.equal(2);
    const tasks = await db('tasks').where({ user_id: owner.user.id }).orderBy('id');
    expect(tasks).to.have.length(2);
    expect(tasks[0].note_id).to.equal(meetingNote.id);
    expect(tasks.some((task) => task.priority === 'urgent')).to.equal(true);

    const applyInbox = await request(app)
      .post('/api/ai/extract/tasks/apply')
      .set(authHeader(owner.token))
      .send({
        destination: 'inbox',
        items: [{ title: 'Follow up with pricing', priority: 'medium' }],
      });
    expect(applyInbox.status).to.equal(201);
    const inbox = await db('inbox_items').where({ user_id: owner.user.id, type: 'task' });
    expect(inbox).to.have.length(1);
    expect(inbox[0].title).to.equal('Follow up with pricing');

    const inboxProject = await request(app)
      .post('/api/ai/extract/tasks/apply')
      .set(authHeader(owner.token))
      .send({
        destination: 'inbox',
        projectId: 5,
        items: [{ title: 'Should fail' }],
      });
    expect(inboxProject.status).to.equal(400);
  });

  it('summarises meetings and organises rough notes without saving a note', async function () {
    const summary = await request(app)
      .post('/api/ai/meetings/summary')
      .set(authHeader(owner.token))
      .send({ noteId: meetingNote.id });
    expect(summary.status).to.equal(200);
    expect(summary.body.data.attendees).to.include('Ali');
    expect(summary.body.data.attendees).to.include('Sara');
    expect(summary.body.data.decisions.join(' ').toLowerCase()).to.include('keep the current plan');
    expect(summary.body.data.actionItems.length).to.be.greaterThan(0);

    const before = await db('notes').where({ user_id: owner.user.id }).count({ total: 'id' });
    const organized = await request(app)
      .post('/api/ai/organize')
      .set(authHeader(owner.token))
      .send({
        text: 'rough notes\n- send invoice\n- follow up with Ali\nOpen question: should we launch in March?\n<script>alert(1)</script>',
      });
    expect(organized.status).to.equal(200);
    expect(organized.body.data.title).to.be.a('string').and.not.equal('');
    expect(organized.body.data.content).to.include('<h2>');
    expect(organized.body.data.content).to.not.include('<script');
    expect(organized.body.data.notice).to.include('Preview only');
    const after = await db('notes').where({ user_id: owner.user.id }).count({ total: 'id' });
    expect(Number(after[0].total)).to.equal(Number(before[0].total));
  });

  it('summarises audio transcripts with speakers and action items', async function () {
    const response = await request(app)
      .post('/api/ai/audio/summary')
      .set(authHeader(owner.token))
      .send({ transcriptId: transcript.id });
    expect(response.status).to.equal(200);
    expect(response.body.data.summary.length).to.be.greaterThan(10);
    expect(response.body.data.actionItems.length).to.be.greaterThan(0);
    expect(response.body.data.source.type).to.equal('transcript');

    const missing = await request(app)
      .post('/api/ai/audio/summary')
      .set(authHeader(owner.token))
      .send({ transcriptId: 999999 });
    expect(missing.status).to.equal(404);
  });

  it('blocks other users, locked notes and invalid payloads', async function () {
    const foreignExtract = await request(app)
      .post('/api/ai/extract/tasks')
      .set(authHeader(other.token))
      .send({ noteId: meetingNote.id });
    expect(foreignExtract.status).to.equal(404);

    const foreignTranscript = await request(app)
      .post('/api/ai/audio/summary')
      .set(authHeader(other.token))
      .send({ transcriptId: transcript.id });
    expect(foreignTranscript.status).to.equal(404);

    const locked = await request(app)
      .post('/api/ai/extract/tasks')
      .set(authHeader(owner.token))
      .send({ noteId: lockedNote.id });
    expect(locked.status).to.equal(403);
    expect(locked.body.error.code).to.equal('NOTE_LOCKED');

    const missingSource = await request(app)
      .post('/api/ai/extract/tasks')
      .set(authHeader(owner.token))
      .send({});
    expect(missingSource.status).to.equal(400);

    const emptyItems = await request(app)
      .post('/api/ai/extract/tasks/apply')
      .set(authHeader(owner.token))
      .send({ destination: 'tasks', items: [] });
    expect(emptyItems.status).to.equal(400);

    const foreignProject = await request(app)
      .post('/api/ai/extract/tasks/apply')
      .set(authHeader(owner.token))
      .send({ destination: 'tasks', projectId: 999999, items: [{ title: 'Task' }] });
    expect(foreignProject.status).to.equal(404);
  });
});
