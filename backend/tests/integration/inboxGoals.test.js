import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import db, { migrateLatest, truncateAll } from '../helpers/db.js';

describe('Universal Inbox and daily goals API', function () {
  this.timeout(30000);
  let user;

  before(async () => {
    await migrateLatest();
  });

  beforeEach(async () => {
    await truncateAll();
    user = await createUserAndToken(app);
  });

  after(async () => {
    await truncateAll();
  });

  const capture = (payload) =>
    request(app).post('/api/inbox').set(authHeader(user.token)).send(payload);

  it('captures notes, tasks, links and ideas and lists them with filters and counts', async () => {
    const note = await capture({
      type: 'note',
      title: 'Meeting thoughts',
      content: 'First line\nSecond line',
    });
    expect(note.status).to.equal(201);
    expect(note.body.data.item).to.include({
      type: 'note',
      title: 'Meeting thoughts',
      status: 'pending',
      organizedTarget: null,
    });

    const task = await capture({ type: 'task', title: 'Send the report' });
    expect(task.status).to.equal(201);

    const link = await capture({
      type: 'link',
      url: 'https://example.com/guide',
      title: 'Reading list',
    });
    expect(link.status).to.equal(201);
    expect(link.body.data.item.url).to.equal('https://example.com/guide');

    const idea = await capture({
      type: 'idea',
      content: 'A quick capture bar on the dashboard',
    });
    expect(idea.status).to.equal(201);
    expect(idea.body.data.item.title).to.equal('');

    const list = await request(app)
      .get('/api/inbox')
      .set(authHeader(user.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.items).to.have.length(4);
    expect(list.body.data.pagination.total).to.equal(4);

    const filtered = await request(app)
      .get('/api/inbox')
      .query({ type: 'link', search: 'reading' })
      .set(authHeader(user.token));
    expect(filtered.status).to.equal(200);
    expect(filtered.body.data.items.map((item) => item.title)).to.deep.equal(['Reading list']);

    const counts = await request(app)
      .get('/api/inbox/counts')
      .set(authHeader(user.token));
    expect(counts.status).to.equal(200);
    expect(counts.body.data).to.include({ pending: 4, organized: 0, total: 4 });
    expect(counts.body.data.byType).to.deep.equal({ note: 1, task: 1, link: 1, idea: 1, file: 0 });
  });

  it('validates captures and edits pending items while rejecting edits after organizing', async () => {
    const missingUrl = await capture({ type: 'link', title: 'No address' });
    expect(missingUrl.status).to.equal(400);
    expect(missingUrl.body.error.code).to.equal('VALIDATION_ERROR');

    const badScheme = await capture({ type: 'link', url: 'javascript:alert(1)' });
    expect(badScheme.status).to.equal(400);

    const missingTaskTitle = await capture({ type: 'task', content: 'No title' });
    expect(missingTaskTitle.status).to.equal(400);
    expect(missingTaskTitle.body.error.code).to.equal('VALIDATION_ERROR');

    const emptyNote = await capture({ type: 'note' });
    expect(emptyNote.status).to.equal(400);

    const emptyIdea = await capture({ type: 'idea' });
    expect(emptyIdea.status).to.equal(400);

    const created = await capture({ type: 'note', title: 'Draft title', content: 'Draft body' });
    const id = created.body.data.item.id;

    const patched = await request(app)
      .patch(`/api/inbox/${id}`)
      .set(authHeader(user.token))
      .send({ title: 'Edited title', content: 'Edited body' });
    expect(patched.status).to.equal(200);
    expect(patched.body.data.item.title).to.equal('Edited title');
    expect(patched.body.data.item.content).to.equal('Edited body');

    const organized = await request(app)
      .post(`/api/inbox/${id}/organize`)
      .set(authHeader(user.token))
      .send({ target: 'note' });
    expect(organized.status).to.equal(200);

    const editOrganized = await request(app)
      .patch(`/api/inbox/${id}`)
      .set(authHeader(user.token))
      .send({ title: 'Should fail' });
    expect(editOrganized.status).to.equal(409);
    expect(editOrganized.body.error.code).to.equal('INBOX_ALREADY_ORGANIZED');

    const organizeAgain = await request(app)
      .post(`/api/inbox/${id}/organize`)
      .set(authHeader(user.token))
      .send({ target: 'note' });
    expect(organizeAgain.status).to.equal(409);
  });

  it('organizes captures into real notes and tasks', async () => {
    const noteCapture = await capture({
      type: 'note',
      title: 'Trip plan',
      content: 'Book train\nPack light',
    });
    const linkCapture = await capture({
      type: 'link',
      url: 'https://example.com/docs',
      title: 'Reference link',
      content: 'Useful section',
    });
    const taskCapture = await capture({
      type: 'idea',
      title: 'Automate backups',
      content: 'Check cron schedule',
    });

    const noteOrganized = await request(app)
      .post(`/api/inbox/${noteCapture.body.data.item.id}/organize`)
      .set(authHeader(user.token))
      .send({ target: 'note', folder: 'Plans' });
    expect(noteOrganized.status).to.equal(200);
    expect(noteOrganized.body.data.target.type).to.equal('note');
    const noteId = noteOrganized.body.data.target.id;

    const fetchedNote = await request(app)
      .get(`/api/notes/${noteId}`)
      .set(authHeader(user.token));
    expect(fetchedNote.status).to.equal(200);
    expect(fetchedNote.body.data.note.title).to.equal('Trip plan');
    expect(fetchedNote.body.data.note.content).to.include('<p>Book train</p>');
    expect(fetchedNote.body.data.note.content).to.include('<p>Pack light</p>');
    expect(fetchedNote.body.data.note.folder).to.equal('Plans');

    const linkOrganized = await request(app)
      .post(`/api/inbox/${linkCapture.body.data.item.id}/organize`)
      .set(authHeader(user.token))
      .send({ target: 'note' });
    expect(linkOrganized.status).to.equal(200);
    const linkNote = await request(app)
      .get(`/api/notes/${linkOrganized.body.data.target.id}`)
      .set(authHeader(user.token));
    expect(linkNote.body.data.note.content).to.include('https://example.com/docs');
    expect(linkNote.body.data.note.content).to.include('Useful section');

    const taskOrganized = await request(app)
      .post(`/api/inbox/${taskCapture.body.data.item.id}/organize`)
      .set(authHeader(user.token))
      .send({ target: 'task', priority: 'high', due_date: '2026-12-30' });
    expect(taskOrganized.status).to.equal(200);
    expect(taskOrganized.body.data.target.type).to.equal('task');
    const taskId = taskOrganized.body.data.target.id;

    const fetchedTask = await request(app)
      .get(`/api/tasks/${taskId}`)
      .set(authHeader(user.token));
    expect(fetchedTask.status).to.equal(200);
    expect(fetchedTask.body.data.task.title).to.equal('Automate backups');
    expect(fetchedTask.body.data.task.description).to.equal('Check cron schedule');
    expect(fetchedTask.body.data.task.priority).to.equal('high');
    expect(fetchedTask.body.data.task.due_date).to.equal('2026-12-30');

    const pending = await request(app).get('/api/inbox').set(authHeader(user.token));
    expect(pending.body.data.items).to.have.length(0);

    const organized = await request(app)
      .get('/api/inbox')
      .query({ status: 'organized' })
      .set(authHeader(user.token));
    expect(organized.body.data.items).to.have.length(3);
    expect(organized.body.data.items.every((item) => item.status === 'organized')).to.equal(true);
    const organizedByType = Object.fromEntries(
      organized.body.data.items.map((item) => [item.type, item]),
    );
    expect(organizedByType.idea.organizedTarget).to.equal('task');
    expect(organizedByType.idea.organizedId).to.equal(taskId);
    expect(organizedByType.link.organizedTarget).to.equal('note');
    expect(organizedByType.note.organizedTarget).to.equal('note');

    const counts = await request(app).get('/api/inbox/counts').set(authHeader(user.token));
    expect(counts.body.data).to.include({ pending: 0, organized: 3, total: 3 });
  });

  it('uploads files to the inbox, serves them privately, and attaches them to notes on organize', async () => {
    const upload = await request(app)
      .post('/api/inbox/files')
      .set(authHeader(user.token))
      .field('title', 'Quarterly notes')
      .attach('file', Buffer.from('inbox file contents'), {
        filename: 'quarterly.txt',
        contentType: 'text/plain',
      });
    expect(upload.status).to.equal(201);
    const item = upload.body.data.item;
    expect(item).to.include({
      type: 'file',
      title: 'Quarterly notes',
      fileName: 'quarterly.txt',
      fileMime: 'text/plain',
      hasFile: true,
    });

    const pendingFiles = await request(app)
      .get('/api/inbox')
      .query({ status: 'pending', type: 'file' })
      .set(authHeader(user.token));
    expect(pendingFiles.status).to.equal(200);
    expect(pendingFiles.body.data.items[0]).to.include({
      id: item.id,
      fileName: 'quarterly.txt',
      hasFile: true,
    });

    const download = await request(app)
      .get(`/api/inbox/${item.id}/file`)
      .set(authHeader(user.token))
      .buffer(true)
      .parse((res, callback) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => callback(null, data));
      });
    expect(download.status).to.equal(200);
    expect(download.body).to.equal('inbox file contents');

    const other = await createUserAndToken(app, { email: 'inbox-other@example.com' });
    const deniedDownload = await request(app)
      .get(`/api/inbox/${item.id}/file`)
      .set(authHeader(other.token));
    expect(deniedDownload.status).to.equal(404);

    const fileTask = await request(app)
      .post(`/api/inbox/${item.id}/organize`)
      .set(authHeader(user.token))
      .send({ target: 'task' });
    expect(fileTask.status).to.equal(400);
    expect(fileTask.body.error.code).to.equal('INBOX_FILE_REQUIRES_NOTE');

    const organized = await request(app)
      .post(`/api/inbox/${item.id}/organize`)
      .set(authHeader(user.token))
      .send({ target: 'note' });
    expect(organized.status).to.equal(200);
    const noteId = organized.body.data.target.id;
    expect(organized.body.data.item.hasFile).to.equal(false);

    const attachments = await request(app)
      .get(`/api/notes/${noteId}/attachments`)
      .set(authHeader(user.token));
    expect(attachments.status).to.equal(200);
    expect(attachments.body.data.attachments).to.have.length(1);
    expect(attachments.body.data.attachments[0]).to.include({
      name: 'quarterly.txt',
      mimeType: 'text/plain',
    });

    const oldDownload = await request(app)
      .get(`/api/inbox/${item.id}/file`)
      .set(authHeader(user.token));
    expect(oldDownload.status).to.equal(404);

    const attachmentFile = await request(app)
      .get(attachments.body.data.attachments[0].url)
      .set(authHeader(user.token));
    expect(attachmentFile.status).to.equal(200);

    const removed = await request(app)
      .delete(`/api/inbox/${item.id}`)
      .set(authHeader(user.token));
    expect(removed.status).to.equal(204);

    const noteStillThere = await request(app)
      .get(`/api/notes/${noteId}`)
      .set(authHeader(user.token));
    expect(noteStillThere.status).to.equal(200);
  });

  it('rejects unsupported files and deletes pending captures cleanly', async () => {
    const badUpload = await request(app)
      .post('/api/inbox/files')
      .set(authHeader(user.token))
      .attach('file', Buffer.from('not really a PDF'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    expect(badUpload.status).to.equal(415);

    const unsupported = await request(app)
      .post('/api/inbox/files')
      .set(authHeader(user.token))
      .attach('file', Buffer.from('binary'), {
        filename: 'tool.exe',
        contentType: 'application/x-msdownload',
      });
    expect(unsupported.status).to.equal(415);

    const created = await capture({ type: 'note', title: 'Throwaway', content: 'Later' });
    const id = created.body.data.item.id;
    const removed = await request(app)
      .delete(`/api/inbox/${id}`)
      .set(authHeader(user.token));
    expect(removed.status).to.equal(204);
    const missing = await request(app)
      .get(`/api/inbox/${id}`)
      .set(authHeader(user.token));
    expect(missing.status).to.equal(404);
  });

  it('keeps inbox items isolated per user', async () => {
    const created = await capture({ type: 'task', title: 'Private capture' });
    const id = created.body.data.item.id;
    const other = await createUserAndToken(app, { email: 'inbox-other2@example.com' });

    const list = await request(app).get('/api/inbox').set(authHeader(other.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.items).to.have.length(0);

    const counts = await request(app).get('/api/inbox/counts').set(authHeader(other.token));
    expect(counts.body.data).to.include({ pending: 0, total: 0 });

    expect(
      (
        await request(app)
          .get(`/api/inbox/${id}`)
          .set(authHeader(other.token))
      ).status,
    ).to.equal(404);
    expect(
      (
        await request(app)
          .patch(`/api/inbox/${id}`)
          .set(authHeader(other.token))
          .send({ title: 'Hijacked' })
      ).status,
    ).to.equal(404);
    expect(
      (
        await request(app)
          .post(`/api/inbox/${id}/organize`)
          .set(authHeader(other.token))
          .send({ target: 'note' })
      ).status,
    ).to.equal(404);
    expect(
      (
        await request(app)
          .delete(`/api/inbox/${id}`)
          .set(authHeader(other.token))
      ).status,
    ).to.equal(404);

    const unauthenticated = await request(app).get('/api/inbox');
    expect(unauthenticated.status).to.equal(401);
  });

  it('creates, lists, updates and deletes daily goals per date with ownership checks', async () => {
    const date = '2026-12-20';
    const created = await request(app)
      .post('/api/goals')
      .set(authHeader(user.token))
      .send({ title: 'Finish the inbox flow', goalDate: date });
    expect(created.status).to.equal(201);
    const goal = created.body.data.goal;
    expect(goal).to.include({
      title: 'Finish the inbox flow',
      goalDate: date,
      completed: false,
    });

    const second = await request(app)
      .post('/api/goals')
      .set(authHeader(user.token))
      .send({ title: 'Walk after lunch', goalDate: date });
    expect(second.status).to.equal(201);

    const otherDate = await request(app)
      .post('/api/goals')
      .set(authHeader(user.token))
      .send({ title: 'Tomorrow goal', goalDate: '2026-12-21' });
    expect(otherDate.status).to.equal(201);

    const list = await request(app)
      .get('/api/goals')
      .query({ date })
      .set(authHeader(user.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.date).to.equal(date);
    expect(list.body.data.goals.map((item) => item.title)).to.deep.equal([
      'Finish the inbox flow',
      'Walk after lunch',
    ]);

    const toggled = await request(app)
      .patch(`/api/goals/${goal.id}`)
      .set(authHeader(user.token))
      .send({ completed: true, title: 'Finish the inbox flow today' });
    expect(toggled.status).to.equal(200);
    expect(toggled.body.data.goal).to.include({
      title: 'Finish the inbox flow today',
      completed: true,
    });

    const invalidDate = await request(app)
      .post('/api/goals')
      .set(authHeader(user.token))
      .send({ title: 'Bad date', goalDate: '2026-02-31' });
    expect(invalidDate.status).to.equal(400);

    const emptyTitle = await request(app)
      .post('/api/goals')
      .set(authHeader(user.token))
      .send({ title: '   ', goalDate: date });
    expect(emptyTitle.status).to.equal(400);

    const other = await createUserAndToken(app, { email: 'goals-other@example.com' });
    const otherList = await request(app)
      .get('/api/goals')
      .query({ date })
      .set(authHeader(other.token));
    expect(otherList.body.data.goals).to.have.length(0);
    expect(
      (
        await request(app)
          .patch(`/api/goals/${goal.id}`)
          .set(authHeader(other.token))
          .send({ completed: false })
      ).status,
    ).to.equal(404);
    expect(
      (
        await request(app)
          .delete(`/api/goals/${goal.id}`)
          .set(authHeader(other.token))
      ).status,
    ).to.equal(404);

    const removed = await request(app)
      .delete(`/api/goals/${goal.id}`)
      .set(authHeader(user.token));
    expect(removed.status).to.equal(204);

    const afterDelete = await request(app)
      .get('/api/goals')
      .query({ date })
      .set(authHeader(user.token));
    expect(afterDelete.body.data.goals).to.have.length(1);
  });

  it('caps daily goals per day and removes them with the owning user', async () => {
    const date = '2026-12-22';
    for (let index = 0; index < 20; index += 1) {
      const response = await request(app)
        .post('/api/goals')
        .set(authHeader(user.token))
        .send({ title: `Goal ${index + 1}`, goalDate: date });
      expect(response.status).to.equal(201);
    }
    const overflow = await request(app)
      .post('/api/goals')
      .set(authHeader(user.token))
      .send({ title: 'One too many', goalDate: date });
    expect(overflow.status).to.equal(400);
    expect(overflow.body.error.code).to.equal('GOAL_LIMIT_REACHED');

    await capture({ type: 'note', title: 'Cascade me', content: 'Body' });
    await db('users').where({ id: user.user.id }).del();
    expect(await db('daily_goals').where({ user_id: user.user.id })).to.have.length(0);
    expect(await db('inbox_items').where({ user_id: user.user.id })).to.have.length(0);
  });
});
