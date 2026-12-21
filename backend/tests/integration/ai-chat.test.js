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

describe('AI document chat (P4.6)', function () {
  this.timeout(50000);

  let owner;
  let other;
  let note;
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
    note = (
      await createNote(owner.token, {
        title: 'Launch budget',
        content:
          '<p>The launch budget is 45000 dollars. It covers advertising, landing page design and launch event costs. The deadline for spending is 2026-12-31.</p>',
      })
    ).body.data.note;
    await createNote(owner.token, {
      title: 'Other note',
      content: '<p>Groceries and weekend plans.</p>',
    });
    lockedNote = (
      await createNote(owner.token, {
        title: 'Private launch notes',
        content: '<p>Secret launch budget is 999999 dollars.</p>',
      })
    ).body.data.note;
    await db('notes').where({ id: lockedNote.id }).update({ lock_password_hash: 'hashed-lock' });
  });

  afterEach(function () {
    env.ai.enabled = originalEnabled;
  });

  it('chats with a single note, cites pages, persists messages and titles the conversation', async function () {
    const created = await request(app)
      .post('/api/ai/conversations')
      .set(authHeader(owner.token))
      .send({ noteId: note.id });
    expect(created.status).to.equal(201);
    expect(created.body.data.kind).to.equal('note');
    expect(created.body.data.noteId).to.equal(note.id);

    const reply = await request(app)
      .post(`/api/ai/conversations/${created.body.data.id}/messages`)
      .set(authHeader(owner.token))
      .send({ content: 'What is the launch budget?' });
    expect(reply.status).to.equal(200);
    expect(reply.body.data.assistantMessage.content.toLowerCase()).to.include('45000');
    expect(reply.body.data.citations.length).to.be.greaterThan(0);
    expect(reply.body.data.citations[0].noteId).to.equal(note.id);
    expect(reply.body.data.conversation.title).to.equal('Launch budget');

    const second = await request(app)
      .post(`/api/ai/conversations/${created.body.data.id}/messages`)
      .set(authHeader(owner.token))
      .send({ content: 'When is the spending deadline?' });
    expect(second.status).to.equal(200);
    expect(second.body.data.assistantMessage.content).to.include('2026-12-31');

    const messages = await db('ai_messages').where({ conversation_id: created.body.data.id }).orderBy('id');
    expect(messages).to.have.length(4);
    expect(messages.map((row) => row.role)).to.deep.equal(['user', 'assistant', 'user', 'assistant']);

    const loaded = await request(app)
      .get(`/api/ai/conversations/${created.body.data.id}`)
      .set(authHeader(owner.token));
    expect(loaded.status).to.equal(200);
    expect(loaded.body.data.messages).to.have.length(4);
    expect(loaded.body.data.messages[1].citations[0].noteId).to.equal(note.id);

    const list = await request(app).get('/api/ai/conversations').set(authHeader(owner.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.items).to.have.length(1);
    expect(list.body.data.items[0].messageCount).to.equal(4);
  });

  it('chats across all owned notes without leaking other users or locked notes', async function () {
    await createNote(other.token, {
      title: 'Other user secret',
      content: '<p>The launch budget in the other account is 777777 dollars.</p>',
    });
    const created = await request(app)
      .post('/api/ai/conversations')
      .set(authHeader(owner.token))
      .send({ title: 'All notes chat' });
    expect(created.status).to.equal(201);
    expect(created.body.data.kind).to.equal('notes');

    const reply = await request(app)
      .post(`/api/ai/conversations/${created.body.data.id}/messages`)
      .set(authHeader(other.token))
      .send({ content: 'What is the launch budget?' });
    expect(reply.status).to.equal(404);

    const ownReply = await request(app)
      .post(`/api/ai/conversations/${created.body.data.id}/messages`)
      .set(authHeader(owner.token))
      .send({ content: 'What is the launch budget?' });
    expect(ownReply.status).to.equal(200);
    expect(ownReply.body.data.assistantMessage.content.toLowerCase()).to.include('45000');
    expect(ownReply.body.data.assistantMessage.content).to.not.include('777777');
    expect(ownReply.body.data.assistantMessage.content).to.not.include('999999');
    expect(ownReply.body.data.citations.every((citation) => citation.noteId !== lockedNote.id)).to.equal(true);
  });

  it('chats with extracted document text and enforces ownership on every conversation route', async function () {
    const [attachmentId] = await db('note_attachments').insert({
      note_id: note.id,
      user_id: owner.user.id,
      file_path: 'proposal-budget.pdf',
      mime_type: 'application/pdf',
      size_bytes: 1024,
    });
    await db('attachment_texts').insert({
      attachment_id: attachmentId,
      user_id: owner.user.id,
      content: 'The proposal total is 78000 dollars for phase one. Phase two is optional.',
      source: 'pdf',
      page_count: 1,
      char_count: 75,
    });

    const created = await request(app)
      .post('/api/ai/conversations')
      .set(authHeader(owner.token))
      .send({ attachmentId });
    expect(created.status).to.equal(201);
    expect(created.body.data.kind).to.equal('document');
    expect(created.body.data.attachmentId).to.equal(attachmentId);

    const reply = await request(app)
      .post(`/api/ai/conversations/${created.body.data.id}/messages`)
      .set(authHeader(owner.token))
      .send({ content: 'What is the proposal total?' });
    expect(reply.status).to.equal(200);
    expect(reply.body.data.assistantMessage.content).to.include('78000');
    expect(reply.body.data.citations[0].attachmentId).to.equal(attachmentId);

    const otherList = await request(app).get('/api/ai/conversations').set(authHeader(other.token));
    expect(otherList.body.data.items).to.have.length(0);
    const otherGet = await request(app)
      .get(`/api/ai/conversations/${created.body.data.id}`)
      .set(authHeader(other.token));
    expect(otherGet.status).to.equal(404);
    const otherDelete = await request(app)
      .delete(`/api/ai/conversations/${created.body.data.id}`)
      .set(authHeader(other.token));
    expect(otherDelete.status).to.equal(404);
    const otherCreate = await request(app)
      .post('/api/ai/conversations')
      .set(authHeader(other.token))
      .send({ attachmentId });
    expect(otherCreate.status).to.equal(404);

    const removed = await request(app)
      .delete(`/api/ai/conversations/${created.body.data.id}`)
      .set(authHeader(owner.token));
    expect(removed.status).to.equal(204);
    const messages = await db('ai_messages').where({ conversation_id: created.body.data.id });
    expect(messages).to.have.length(0);
  });

  it('validates scope, locked notes and empty messages', async function () {
    const lockedCreate = await request(app)
      .post('/api/ai/conversations')
      .set(authHeader(owner.token))
      .send({ noteId: lockedNote.id });
    expect(lockedCreate.status).to.equal(403);

    const bothScopes = await request(app)
      .post('/api/ai/conversations')
      .set(authHeader(owner.token))
      .send({ noteId: note.id, attachmentId: 1 });
    expect(bothScopes.status).to.equal(400);

    const conversation = await request(app)
      .post('/api/ai/conversations')
      .set(authHeader(owner.token))
      .send({ noteId: note.id });
    expect(conversation.status).to.equal(201);

    const empty = await request(app)
      .post(`/api/ai/conversations/${conversation.body.data.id}/messages`)
      .set(authHeader(owner.token))
      .send({ content: '   ' });
    expect(empty.status).to.equal(400);

    const anonymous = await request(app).get('/api/ai/conversations');
    expect(anonymous.status).to.equal(401);

    await db('notes').where({ id: note.id }).update({ lock_password_hash: 'now-locked' });
    const blocked = await request(app)
      .post(`/api/ai/conversations/${conversation.body.data.id}/messages`)
      .set(authHeader(owner.token))
      .send({ content: 'What is the budget?' });
    expect(blocked.status).to.equal(403);
    const userMessages = await db('ai_messages').where({ conversation_id: conversation.body.data.id, role: 'user' });
    expect(userMessages).to.have.length(0);
  });
});
