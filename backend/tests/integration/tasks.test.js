import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function dateOffset(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

async function createNote(token, body = {}) {
  const response = await request(app)
    .post('/api/notes')
    .set(authHeader(token))
    .send({ title: 'Linked note', content: '<p>note body</p>', ...body });
  expect(response.status).to.equal(201);
  return response.body.data.note;
}

async function createTask(token, body = {}) {
  return request(app)
    .post('/api/tasks')
    .set(authHeader(token))
    .send({ title: 'Write tests', ...body });
}

function listTasks(token, query = '') {
  return request(app).get(`/api/tasks${query}`).set(authHeader(token));
}

function patchTask(token, id, body) {
  return request(app).patch(`/api/tasks/${id}`).set(authHeader(token)).send(body);
}

describe('task management', function () {
  this.timeout(20000);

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

  it('creates standalone tasks by default and only auto-creates a note when asked', async function () {
    const response = await createTask(owner.token, {
      title: '  Ship the task board  ',
      description: 'Short description',
      subtasks: [
        { title: 'Design card', is_completed: true },
        { title: 'Wire API' },
      ],
    });

    expect(response.status).to.equal(201);
    const task = response.body.data.task;
    expect(task).to.include({
      title: 'Ship the task board',
      description: 'Short description',
      status: 'pending',
      priority: 'none',
      start_date: null,
      due_date: null,
      completed_at: null,
      archived_at: null,
      deleted_at: null,
      note_id: null,
      note: null,
    });
    expect(task.subtask_count).to.equal(2);
    expect(task.completed_subtask_count).to.equal(1);
    expect(task.completion_percentage).to.equal(50);
    expect(task.subtasks.map((item) => item.title)).to.deep.equal(['Design card', 'Wire API']);

    const notesAfterStandalone = await request(app)
      .get('/api/notes')
      .set(authHeader(owner.token));
    expect(notesAfterStandalone.body.data.notes).to.have.length(0);

    const linkedResponse = await createTask(owner.token, {
      title: 'Ship with notes',
      create_note: true,
    });
    expect(linkedResponse.status).to.equal(201);
    const linkedTask = linkedResponse.body.data.task;
    expect(linkedTask.note).to.be.an('object');
    expect(linkedTask.note.title).to.equal('Ship with notes');
    expect(linkedTask.note_id).to.equal(linkedTask.note.id);
    const notes = await request(app).get('/api/notes').set(authHeader(owner.token));
    expect(notes.body.data.notes.map((note) => note.id)).to.include(linkedTask.note_id);
  });

  it('links a task to an existing note and inherits its category and tags', async function () {
    const createdNote = await createNote(owner.token, { title: 'Quarterly plan' });
    await request(app)
      .put(`/api/notes/${createdNote.id}`)
      .set(authHeader(owner.token))
      .send({ category: 'Work' });
    await request(app)
      .post(`/api/notes/${createdNote.id}/tags`)
      .set(authHeader(owner.token))
      .send({ name: 'roadmap' });

    const first = await createTask(owner.token, { title: 'Task one', note_id: createdNote.id });
    const second = await createTask(owner.token, { title: 'Task two', note_id: createdNote.id });
    expect(first.status).to.equal(201);
    expect(second.status).to.equal(201);
    expect(first.body.data.task.note_id).to.equal(createdNote.id);
    expect(second.body.data.task.note_id).to.equal(createdNote.id);
    expect(first.body.data.task.category).to.equal('Work');
    expect(first.body.data.task.tags.map((tag) => tag.name)).to.deep.equal(['roadmap']);
    expect(first.body.data.task.note_title).to.equal('Quarterly plan');

    const extraTasks = await listTasks(owner.token);
    expect(extraTasks.body.data.tasks).to.have.length(2);
    const linkedNotes = await request(app).get('/api/notes').set(authHeader(owner.token));
    expect(linkedNotes.body.data.notes).to.have.length(1);
  });

  it('validates title, dates, priorities and linked note ownership', async function () {
    const missingTitle = await request(app)
      .post('/api/tasks')
      .set(authHeader(owner.token))
      .send({ title: '   ' });
    expect(missingTitle.status).to.equal(400);

    const invalidRange = await createTask(owner.token, {
      title: 'Date range',
      start_date: dateOffset(3),
      due_date: dateOffset(1),
    });
    expect(invalidRange.status).to.equal(400);
    expect(invalidRange.body.error.code).to.equal('INVALID_DATE_RANGE');

    const invalidPriority = await createTask(owner.token, {
      title: 'Priority',
      priority: 'critical',
    });
    expect(invalidPriority.status).to.equal(400);

    const urgent = await createTask(owner.token, {
      title: 'Urgent task',
      priority: 'urgent',
    });
    expect(urgent.status).to.equal(201);
    expect(urgent.body.data.task.priority).to.equal('urgent');

    const strangerNote = await createNote(stranger.token, { title: 'Private' });
    const foreignLink = await createTask(owner.token, {
      title: 'Sneaky',
      note_id: strangerNote.id,
    });
    expect(foreignLink.status).to.equal(404);
    expect(foreignLink.body.error.code).to.equal('TASK_NOTE_NOT_FOUND');
  });

  it('moves between statuses, stamps completed_at and clears it on reopen', async function () {
    const created = await createTask(owner.token, { title: 'Status flow' });
    const id = created.body.data.task.id;

    const started = await patchTask(owner.token, id, { status: 'in_progress' });
    expect(started.status).to.equal(200);
    expect(started.body.data.task).to.include({ status: 'in_progress', completed_at: null });

    const completed = await patchTask(owner.token, id, { status: 'completed' });
    expect(completed.body.data.task.status).to.equal('completed');
    expect(completed.body.data.task.completed_at).to.be.a('string');

    const reopened = await patchTask(owner.token, id, { status: 'in_progress' });
    expect(reopened.body.data.task.status).to.equal('in_progress');
    expect(reopened.body.data.task.completed_at).to.equal(null);

    const direct = await patchTask(owner.token, id, { status: 'pending' });
    expect(direct.body.data.task.status).to.equal('pending');
  });

  it('updates properties, dates and checklist subtasks without losing existing ids', async function () {
    const created = await createTask(owner.token, {
      title: 'Editable',
      note_id: (await createNote(owner.token, { title: 'Note for editable' })).id,
      subtasks: [
        { title: 'First', is_completed: false },
        { title: 'Second', is_completed: false },
      ],
    });
    const task = created.body.data.task;
    const firstSubtaskId = task.subtasks[0].id;

    const updated = await patchTask(owner.token, task.id, {
      title: 'Edited task',
      description: 'Updated description',
      priority: 'high',
      start_date: dateOffset(0),
      due_date: dateOffset(2),
      subtasks: [
        { id: firstSubtaskId, title: 'First edited', is_completed: true },
        { title: 'Third new', is_completed: false },
      ],
    });
    expect(updated.status).to.equal(200);
    const result = updated.body.data.task;
    expect(result).to.include({
      title: 'Edited task',
      description: 'Updated description',
      priority: 'high',
      start_date: dateOffset(0),
      due_date: dateOffset(2),
      subtask_count: 2,
      completed_subtask_count: 1,
    });
    expect(result.subtasks[0].id).to.equal(firstSubtaskId);
    expect(result.subtasks.map((item) => item.title)).to.deep.equal(['First edited', 'Third new']);

    const cleared = await patchTask(owner.token, task.id, {
      priority: 'none',
      due_date: null,
    });
    expect(cleared.body.data.task.priority).to.equal('none');
    expect(cleared.body.data.task.due_date).to.equal(null);

    const badRange = await patchTask(owner.token, task.id, {
      start_date: dateOffset(5),
      due_date: dateOffset(1),
    });
    expect(badRange.status).to.equal(400);

    const empty = await patchTask(owner.token, task.id, {});
    expect(empty.status).to.equal(400);
  });

  it('handles archive, trash, restore, permanent delete and keeps the linked note', async function () {
    const note = await createNote(owner.token, { title: 'Lifecycle note' });
    const task = (await createTask(owner.token, { title: 'Lifecycle', note_id: note.id })).body.data.task;
    const noteId = task.note_id;
    const id = task.id;

    const archived = await request(app)
      .post(`/api/tasks/${id}/archive`)
      .set(authHeader(owner.token));
    expect(archived.status).to.equal(200);
    expect(archived.body.data.task.archived_at).to.be.a('string');
    expect((await listTasks(owner.token)).body.data.tasks).to.have.length(0);
    expect((await listTasks(owner.token, '?view=archive')).body.data.tasks.map((t) => t.id)).to.deep.equal([id]);

    const unarchived = await request(app)
      .post(`/api/tasks/${id}/unarchive`)
      .set(authHeader(owner.token));
    expect(unarchived.body.data.task.archived_at).to.equal(null);

    const trashed = await request(app).delete(`/api/tasks/${id}`).set(authHeader(owner.token));
    expect(trashed.status).to.equal(204);
    expect((await listTasks(owner.token)).body.data.tasks).to.have.length(0);
    expect((await listTasks(owner.token, '?view=trash')).body.data.tasks.map((t) => t.id)).to.deep.equal([id]);
    expect((await request(app).get(`/api/notes/${noteId}`).set(authHeader(owner.token))).status).to.equal(200);

    const restored = await request(app)
      .post(`/api/tasks/${id}/restore`)
      .set(authHeader(owner.token));
    expect(restored.status).to.equal(200);
    expect(restored.body.data.task.deleted_at).to.equal(null);

    await request(app).delete(`/api/notes/${noteId}`).set(authHeader(owner.token));
    const permTask = await request(app)
      .delete(`/api/tasks/${id}/permanent`)
      .set(authHeader(owner.token));
    expect(permTask.status).to.equal(204);
    expect((await request(app).get(`/api/tasks/${id}`).set(authHeader(owner.token))).status).to.equal(404);

    const noteStillExists = await request(app)
      .get(`/api/notes/${noteId}`)
      .set(authHeader(owner.token));
    expect(noteStillExists.status).to.equal(404);
    const restoredNote = await request(app)
      .post(`/api/notes/${noteId}/restore`)
      .set(authHeader(owner.token));
    expect(restoredNote.status).to.equal(200);
    expect(restoredNote.body.data.note.id).to.equal(noteId);
  });

  it('duplicates into a new pending task with unchecked checklist items on the same note', async function () {
    const note = await createNote(owner.token, { title: 'Duplicate note' });
    const source = (
      await createTask(owner.token, {
        title: 'Original task',
        description: 'Keep me',
        note_id: note.id,
        status: 'completed',
        priority: 'high',
        due_date: dateOffset(1),
        subtasks: [{ title: 'Done item', is_completed: true }],
      })
    ).body.data.task;

    const response = await request(app)
      .post(`/api/tasks/${source.id}/duplicate`)
      .set(authHeader(owner.token));
    expect(response.status).to.equal(201);
    const copy = response.body.data.task;
    expect(copy.id).to.not.equal(source.id);
    expect(copy.title).to.equal('Original task (copy)');
    expect(copy.note_id).to.equal(source.note_id);
    expect(copy.status).to.equal('pending');
    expect(copy.completed_at).to.equal(null);
    expect(copy.priority).to.equal('high');
    expect(copy.subtasks).to.have.length(1);
    expect(copy.subtasks[0].is_completed).to.equal(false);

    const notes = await request(app).get('/api/notes').set(authHeader(owner.token));
    expect(notes.body.data.notes).to.have.length(1);
  });

  it('returns summary counts, completion rate and upcoming tasks', async function () {
    await createTask(owner.token, { title: 'Pending future', due_date: dateOffset(3) });
    await createTask(owner.token, { title: 'Overdue task', due_date: dateOffset(-2) });
    const done = await createTask(owner.token, { title: 'Done task', due_date: dateOffset(-1) });
    await patchTask(owner.token, done.body.data.task.id, { status: 'completed' });
    const archived = await createTask(owner.token, { title: 'Archived task' });
    await request(app)
      .post(`/api/tasks/${archived.body.data.task.id}/archive`)
      .set(authHeader(owner.token));

    const response = await request(app).get('/api/tasks/summary').set(authHeader(owner.token));
    expect(response.status).to.equal(200);
    const data = response.body.data;
    expect(data.counts).to.include({
      active: 3,
      pending: 2,
      in_progress: 0,
      completed: 1,
      overdue: 1,
      upcoming: 1,
      archive: 1,
      trash: 0,
    });
    expect(data.completionRate).to.equal(33);
    expect(data.upcomingTasks.map((task) => task.title)).to.include('Overdue task');
    expect(data.upcomingTasks.map((task) => task.title)).to.not.include('Archived task');
  });

  it('filters and searches across task fields and linked note/subtask text', async function () {
    const workNote = await createNote(owner.token, { title: 'Work notebook' });
    const categorized = await request(app)
      .put(`/api/notes/${workNote.id}`)
      .set(authHeader(owner.token))
      .send({ category: 'Work' });
    const workFolderId = categorized.body.data.note.folder_id;
    await request(app)
      .post(`/api/notes/${workNote.id}/tags`)
      .set(authHeader(owner.token))
      .send({ name: 'client' });

    const alpha = (
      await createTask(owner.token, {
        title: 'Alpha launch',
        note_id: workNote.id,
        priority: 'high',
        due_date: dateOffset(1),
        subtasks: [{ title: 'Email newsletter' }],
      })
    ).body.data.task;
    await createTask(owner.token, {
      title: 'Beta cleanup',
      priority: 'low',
      due_date: dateOffset(-2),
    });
    await createTask(owner.token, { title: 'Gamma no date' });

    expect((await listTasks(owner.token, '?search=newsletter')).body.data.tasks.map((t) => t.id)).to.deep.equal([alpha.id]);
    expect((await listTasks(owner.token, '?search=Work%20notebook')).body.data.tasks.map((t) => t.id)).to.deep.equal([alpha.id]);
    expect((await listTasks(owner.token, '?priority=high')).body.data.tasks.map((t) => t.id)).to.deep.equal([alpha.id]);
    expect((await listTasks(owner.token, '?due=overdue')).body.data.tasks.map((t) => t.title)).to.deep.equal(['Beta cleanup']);
    expect((await listTasks(owner.token, '?due=none')).body.data.tasks.map((t) => t.title)).to.deep.equal(['Gamma no date']);
    expect((await listTasks(owner.token, `?category=${workFolderId}`)).body.data.tasks.map((t) => t.id)).to.deep.equal([alpha.id]);
    expect((await listTasks(owner.token, '?search=Work')).body.data.total).to.equal(1);

    const tags = await request(app).get('/api/tags').set(authHeader(owner.token));
    const clientTag = tags.body.data.tags.find((tag) => tag.name === 'client');
    expect((await listTasks(owner.token, `?tag=${clientTag.id}`)).body.data.tasks.map((t) => t.id)).to.deep.equal([alpha.id]);

    const sorted = await listTasks(owner.token, '?sort=priority_desc');
    expect(sorted.body.data.tasks[0].title).to.equal('Alpha launch');

    const unknownQuery = await listTasks(owner.token, '?bogus=1');
    expect(unknownQuery.status).to.equal(400);
  });

  it('serves the smart Today view with overdue, due-today and in-progress tasks only', async function () {
    const overdue = (await createTask(owner.token, { title: 'Overdue', due_date: dateOffset(-1) })).body.data.task;
    const dueToday = (await createTask(owner.token, { title: 'Due today', due_date: dateOffset(0) })).body.data.task;
    const inProgress = (await createTask(owner.token, { title: 'Working', due_date: dateOffset(10) })).body.data.task;
    await patchTask(owner.token, inProgress.id, { status: 'in_progress' });
    await createTask(owner.token, { title: 'Future', due_date: dateOffset(5) });
    const done = (await createTask(owner.token, { title: 'Finished today', due_date: dateOffset(0) })).body.data.task;
    await patchTask(owner.token, done.id, { status: 'completed' });

    const today = await listTasks(owner.token, '?view=today');
    expect(today.status).to.equal(200);
    expect(today.body.data.tasks.map((t) => t.id).sort((a, b) => a - b)).to.deep.equal(
      [overdue.id, dueToday.id, inProgress.id].sort((a, b) => a - b),
    );
  });

  it('supports bulk status, priority, archive, trash and restore', async function () {
    const one = (await createTask(owner.token, { title: 'One' })).body.data.task;
    const two = (await createTask(owner.token, { title: 'Two' })).body.data.task;
    const ids = [one.id, two.id];

    const status = await request(app)
      .post('/api/tasks/bulk')
      .set(authHeader(owner.token))
      .send({ ids, action: 'status', value: 'in_progress' });
    expect(status.status).to.equal(200);
    expect((await listTasks(owner.token, '?status=in_progress')).body.data.total).to.equal(2);

    const completed = await request(app)
      .post('/api/tasks/bulk')
      .set(authHeader(owner.token))
      .send({ ids, action: 'status', value: 'completed' });
    expect(completed.status).to.equal(200);
    const completedList = await listTasks(owner.token, '?status=completed');
    expect(completedList.body.data.tasks.every((task) => task.completed_at)).to.equal(true);

    await request(app)
      .post('/api/tasks/bulk')
      .set(authHeader(owner.token))
      .send({ ids, action: 'priority', value: 'high' });
    expect((await listTasks(owner.token, '?priority=high')).body.data.total).to.equal(2);

    await request(app)
      .post('/api/tasks/bulk')
      .set(authHeader(owner.token))
      .send({ ids, action: 'archive' });
    expect((await listTasks(owner.token, '?view=archive')).body.data.total).to.equal(2);

    await request(app)
      .post('/api/tasks/bulk')
      .set(authHeader(owner.token))
      .send({ ids, action: 'trash' });
    expect((await listTasks(owner.token, '?view=trash')).body.data.total).to.equal(2);

    await request(app)
      .post('/api/tasks/bulk')
      .set(authHeader(owner.token))
      .send({ ids, action: 'restore' });
    expect((await listTasks(owner.token, '?view=archive')).body.data.total).to.equal(2);
  });

  it('blocks permanent note deletion while linked tasks exist, even from trash', async function () {
    const note = await createNote(owner.token, { title: 'Protected note' });
    const task = (await createTask(owner.token, { title: 'Linked task', note_id: note.id })).body.data.task;

    await request(app).delete(`/api/notes/${note.id}`).set(authHeader(owner.token));
    const blocked = await request(app)
      .delete(`/api/notes/${note.id}/permanent`)
      .set(authHeader(owner.token));
    expect(blocked.status).to.equal(409);
    expect(blocked.body.error.code).to.equal('NOTE_HAS_TASKS');
    expect(blocked.body.error.message).to.include('1 task is linked');

    await request(app)
      .delete(`/api/tasks/${task.id}/permanent`)
      .set(authHeader(owner.token));
    const allowed = await request(app)
      .delete(`/api/notes/${note.id}/permanent`)
      .set(authHeader(owner.token));
    expect(allowed.status).to.equal(204);
  });

  it('stores task-only categories and tags, persists them in meta and filters by them', async function () {
    const first = await createTask(owner.token, {
      title: 'Focus block',
      task_category: '  Deep Work  ',
      task_tags: ['focus', 'Deep work', 'focus'],
    });
    expect(first.status).to.equal(201);
    const firstTask = first.body.data.task;
    expect(firstTask.task_category).to.include({ name: 'Deep Work' });
    expect(firstTask.task_tags.map((tag) => tag.name.toLowerCase()).sort()).to.deep.equal([
      'deep work',
      'focus',
    ]);

    const second = await createTask(owner.token, {
      title: 'Second focus block',
      task_category: 'deep work',
      task_tags: ['focus'],
    });
    expect(second.status).to.equal(201);
    const secondTask = second.body.data.task;
    expect(secondTask.task_category.id).to.equal(firstTask.task_category.id);

    const focusTag = firstTask.task_tags.find((tag) => tag.name.toLowerCase() === 'focus');
    const meta = await request(app).get('/api/tasks/meta').set(authHeader(owner.token));
    expect(meta.status).to.equal(200);
    expect(meta.body.data.categories.map((category) => category.name)).to.deep.equal(['Deep Work']);
    expect(meta.body.data.tags.map((tag) => tag.name.toLowerCase()).sort()).to.deep.equal([
      'deep work',
      'focus',
    ]);

    const filteredByCategory = await listTasks(
      owner.token,
      `?task_category=${firstTask.task_category.id}`,
    );
    expect(filteredByCategory.body.data.total).to.equal(2);

    const filteredByTag = await listTasks(owner.token, `?task_tag=${focusTag.id}`);
    expect(filteredByTag.body.data.total).to.equal(2);

    const searched = await listTasks(owner.token, '?search=Deep%20Work');
    expect(searched.body.data.tasks.map((task) => task.id).sort()).to.deep.equal(
      [firstTask.id, secondTask.id].sort((a, b) => a - b),
    );

    const cleared = await patchTask(owner.token, firstTask.id, {
      task_category: '',
      task_tags: [],
    });
    expect(cleared.status).to.equal(200);
    expect(cleared.body.data.task.task_category).to.equal(null);
    expect(cleared.body.data.task.task_tags).to.deep.equal([]);

    const strangerMeta = await request(app)
      .get('/api/tasks/meta')
      .set(authHeader(stranger.token));
    expect(strangerMeta.body.data.categories).to.deep.equal([]);
    expect(strangerMeta.body.data.tags).to.deep.equal([]);

    const foreignCategory = await createTask(stranger.token, {
      title: 'Private category',
      task_category: 'Private',
    });
    const forbiddenCategory = await patchTask(owner.token, secondTask.id, {
      category_id: foreignCategory.body.data.task.category_id,
    });
    expect(forbiddenCategory.status).to.equal(404);
    expect(forbiddenCategory.body.error.code).to.equal('TASK_CATEGORY_NOT_FOUND');
  });

  it('tracks manual and checklist completion percentages and validates the range', async function () {
    const manual = await createTask(owner.token, { title: 'Manual progress', progress: 60 });
    expect(manual.status).to.equal(201);
    expect(manual.body.data.task).to.include({ progress: 60, completion_percentage: 60 });

    const checklist = await createTask(owner.token, {
      title: 'Checklist progress',
      progress: 60,
      subtasks: [
        { title: 'Done step', is_completed: true },
        { title: 'Open step', is_completed: false },
      ],
    });
    expect(checklist.status).to.equal(201);
    expect(checklist.body.data.task.completion_percentage).to.equal(50);

    const id = checklist.body.data.task.id;
    const finished = await patchTask(owner.token, id, {
      subtasks: [
        { title: 'Done step', is_completed: true },
        { title: 'Open step', is_completed: true },
      ],
    });
    expect(finished.body.data.task.completion_percentage).to.equal(100);

    const completed = await patchTask(owner.token, id, { status: 'completed' });
    expect(completed.body.data.task).to.include({ progress: 100, completion_percentage: 100 });

    const manualId = manual.body.data.task.id;
    const doneManual = await patchTask(owner.token, manualId, { status: 'completed' });
    expect(doneManual.body.data.task.completion_percentage).to.equal(100);
    const reopened = await patchTask(owner.token, manualId, { status: 'in_progress' });
    expect(reopened.body.data.task.progress).to.equal(0);
    expect(reopened.body.data.task.completion_percentage).to.equal(0);

    const tooHigh = await createTask(owner.token, { title: 'Bad progress', progress: 101 });
    expect(tooHigh.status).to.equal(400);
  });

  it('sorts urgent tasks ahead of high priority and supports unlinked updates', async function () {
    const low = (await createTask(owner.token, { title: 'Low', priority: 'low' })).body.data.task;
    const urgent = (await createTask(owner.token, { title: 'Urgent', priority: 'urgent' })).body.data.task;
    await createTask(owner.token, { title: 'High', priority: 'high' });

    const sorted = await listTasks(owner.token, '?sort=priority_desc');
    expect(sorted.body.data.tasks[0].id).to.equal(urgent.id);
    expect(sorted.body.data.tasks.map((task) => task.id)).to.include(low.id);

    const note = await createNote(owner.token, { title: 'Unlink me' });
    const linked = await createTask(owner.token, { title: 'Linked', note_id: note.id });
    const unlinked = await patchTask(owner.token, linked.body.data.task.id, { note_id: null });
    expect(unlinked.status).to.equal(200);
    expect(unlinked.body.data.task).to.include({ note_id: null, note: null });
  });

  it('converts tasks back into notes with description and checklist preserved', async function () {
    const created = await createTask(owner.token, {
      title: 'Convert this task',
      description: 'Line one\nLine two',
      priority: 'urgent',
      subtasks: [
        { title: 'Done step', is_completed: true },
        { title: 'Open step', is_completed: false },
      ],
    });
    const task = created.body.data.task;

    const converted = await request(app)
      .post(`/api/tasks/${task.id}/convert-to-note`)
      .set(authHeader(owner.token));
    expect(converted.status).to.equal(201);
    expect(converted.body.data.linked).to.equal(true);
    const { note } = converted.body.data;
    expect(note.title).to.equal('Convert this task');
    expect(note.content).to.include('Line one');
    expect(note.content).to.include('Line two');
    expect(note.content).to.include('data-type="taskList"');
    expect(note.content).to.include('Done step');
    expect(note.content).to.include('Open step');
    expect(converted.body.data.task.note_id).to.equal(note.id);

    await request(app).delete(`/api/notes/${note.id}`).set(authHeader(owner.token));
    const blocked = await request(app)
      .delete(`/api/notes/${note.id}/permanent`)
      .set(authHeader(owner.token));
    expect(blocked.status).to.equal(409);
    expect(blocked.body.error.code).to.equal('NOTE_HAS_TASKS');

    const originalNote = await createNote(owner.token, { title: 'Original note' });
    const linkedTask = (
      await createTask(owner.token, { title: 'Already linked', note_id: originalNote.id })
    ).body.data.task;
    const secondConvert = await request(app)
      .post(`/api/tasks/${linkedTask.id}/convert-to-note`)
      .set(authHeader(owner.token));
    expect(secondConvert.status).to.equal(201);
    expect(secondConvert.body.data.linked).to.equal(false);
    expect(secondConvert.body.data.task.note_id).to.equal(originalNote.id);
    expect(secondConvert.body.data.note.id).to.not.equal(originalNote.id);
  });

  it('enforces authentication and per-user ownership on every task path', async function () {
    const unauthorized = await request(app).get('/api/tasks');
    expect(unauthorized.status).to.equal(401);

    const task = (await createTask(owner.token, { title: 'Mine' })).body.data.task;
    const strangerList = await listTasks(stranger.token);
    expect(strangerList.body.data.tasks).to.have.length(0);
    expect((await request(app).get(`/api/tasks/${task.id}`).set(authHeader(stranger.token))).status).to.equal(404);
    expect((await patchTask(stranger.token, task.id, { title: 'Stolen' })).status).to.equal(404);
    expect((await request(app).delete(`/api/tasks/${task.id}`).set(authHeader(stranger.token))).status).to.equal(404);
    expect(
      (
        await request(app)
          .post(`/api/tasks/${task.id}/duplicate`)
          .set(authHeader(stranger.token))
      ).status,
    ).to.equal(404);

    const bulk = await request(app)
      .post('/api/tasks/bulk')
      .set(authHeader(stranger.token))
      .send({ ids: [task.id], action: 'trash' });
    expect(bulk.status).to.equal(200);
    expect(bulk.body.data.updated).to.equal(0);
    expect((await request(app).get(`/api/tasks/${task.id}`).set(authHeader(owner.token))).status).to.equal(200);
  });
});
