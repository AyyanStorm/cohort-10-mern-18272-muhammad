import { expect } from 'chai';
import sinon from 'sinon';

import aiRepository, { parseTags } from '../../../src/repositories/aiRepository.js';
import {
  acceptSuggestions,
  dismissSuggestions,
  handleAiTagJob,
} from '../../../src/services/aiSuggestions.js';
import llmClient from '../../../src/services/llmClient.js';
import db, { migrateLatest, truncateAll } from '../../helpers/db.js';

const LONG_TEXT =
  '<p>Quarterly planning notes for the design team, covering hiring, roadmap and budget.</p>';

async function seed({ content = LONG_TEXT, aiTags = null } = {}) {
  const [userId] = await db('users').insert({
    name: 'AI Owner',
    email: `ai-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`,
    password_hash: 'x',
  });
  const [noteId] = await db('notes').insert({
    user_id: userId,
    title: 'Planning',
    content,
    ai_status: 'pending',
    ai_tags: aiTags ? JSON.stringify(aiTags) : null,
    ai_title: aiTags ? 'Planned quarter' : null,
    ai_folder_suggestion: aiTags ? 'Work' : null,
  });
  return { userId, noteId };
}

describe('ai suggestions', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  afterEach(function () {
    sinon.restore();
  });

  describe('handleAiTagJob', function () {
    it('shortens an over-long title to 50 characters at a word boundary', async function () {
      const { noteId } = await seed();
      sinon.stub(llmClient, 'suggestTags').resolves(
        JSON.stringify({
          title:
            'Quarterly planning notes for the design team covering hiring, roadmap, budget and more',
          tags: ['planning'],
          folder: 'Work',
        }),
      );

      const result = await handleAiTagJob({ noteId });

      expect(result.status).to.equal('done');
      const row = await db('notes').where({ id: noteId }).first();
      expect(row.ai_title.length).to.be.at.most(50);
      expect(row.ai_title).to.not.match(/[\s,;:.-]$/);
      expect(row.ai_title.startsWith('Quarterly planning notes')).to.equal(true);
    });

    it('stores valid suggestions and marks the note done', async function () {
      const { noteId } = await seed();
      sinon.stub(llmClient, 'suggestTags').resolves(
        JSON.stringify({ title: 'Quarterly planning', tags: ['planning', 'design-team'], folder: 'Work' }),
      );

      const result = await handleAiTagJob({ noteId });

      expect(result.status).to.equal('done');
      const row = await db('notes').where({ id: noteId }).first();
      expect(row.ai_status).to.equal('done');
      expect(row.ai_title).to.equal('Quarterly planning');
      expect(parseTags(row.ai_tags)).to.deep.equal(['planning', 'design-team']);
      expect(row.ai_folder_suggestion).to.equal('Work');
      // The user's own title must never be touched.
      expect(row.title).to.equal('Planning');
    });

    it('retries once on invalid JSON and then marks the note failed', async function () {
      const { noteId } = await seed();
      const stub = sinon.stub(llmClient, 'suggestTags').resolves('this is not json');

      const result = await handleAiTagJob({ noteId });

      expect(result.status).to.equal('failed');
      expect(stub.callCount).to.equal(2);
      const row = await db('notes').where({ id: noteId }).first();
      expect(row.ai_status).to.equal('failed');
      expect(row.ai_title).to.equal(null);
    });

    it('retries once on a provider timeout and then marks the note failed', async function () {
      const { noteId } = await seed();
      const stub = sinon.stub(llmClient, 'suggestTags').rejects(new Error('LLM request timed out after 50ms'));

      const result = await handleAiTagJob({ noteId });

      expect(result.status).to.equal('failed');
      expect(stub.callCount).to.equal(2);
      const row = await db('notes').where({ id: noteId }).first();
      expect(row.ai_status).to.equal('failed');
    });

    it('rejects semantically invalid output (bad tag case) after one retry', async function () {
      const { noteId } = await seed();
      const stub = sinon
        .stub(llmClient, 'suggestTags')
        .resolves(JSON.stringify({ title: 'X', tags: ['Not Lowercase'], folder: '' }));

      const result = await handleAiTagJob({ noteId });

      expect(result.status).to.equal('failed');
      expect(stub.callCount).to.equal(2);
    });

    it('skips the model entirely for notes under 30 characters of text', async function () {
      const { noteId } = await seed({ content: '<p>too short</p>' });
      const stub = sinon.stub(llmClient, 'suggestTags').resolves('{}');

      const result = await handleAiTagJob({ noteId });

      expect(result.reason).to.equal('too short');
      expect(stub.called).to.equal(false);
      const row = await db('notes').where({ id: noteId }).first();
      expect(row.ai_status).to.equal('done');
    });

    it('truncates long notes to 4000 characters before calling the model', async function () {
      const { noteId } = await seed({ content: `<p>${'word '.repeat(2000)}</p>` });
      const stub = sinon
        .stub(llmClient, 'suggestTags')
        .resolves(JSON.stringify({ title: 'Long', tags: ['long'], folder: '' }));

      await handleAiTagJob({ noteId });

      const [{ text }] = stub.firstCall.args;
      expect(text).to.have.lengthOf(4000);
    });
  });

  describe('acceptSuggestions', function () {
    it('adds suggested tags without removing tags the user already has', async function () {
      const { userId, noteId } = await seed({ aiTags: ['planning', 'design-team'] });

      // The user already tagged this note by hand.
      const [mineId] = await db('tags').insert({ user_id: userId, name: 'mine' });
      await db('note_tags').insert({ note_id: noteId, tag_id: mineId });

      await acceptSuggestions(userId, noteId, { tags: ['planning'] });

      const applied = await aiRepository.listTags(noteId);
      const names = applied.map((tag) => tag.name).sort();
      expect(names).to.deep.equal(['mine', 'planning']);
    });

    it('creates and assigns the suggested folder', async function () {
      const { userId, noteId } = await seed({ aiTags: ['planning'] });

      await acceptSuggestions(userId, noteId, {});

      const note = await db('notes').where({ id: noteId }).first();
      const folder = await db('folders').where({ id: note.folder_id }).first();
      expect(folder.name).to.equal('Work');
      expect(folder.user_id).to.equal(userId);
      // The user-entered title is untouched, still the original.
      expect(note.title).to.equal('Planning');
    });

    it('rejects a note owned by somebody else', async function () {
      const { noteId } = await seed({ aiTags: ['planning'] });
      const [otherId] = await db('users').insert({
        name: 'Other',
        email: `other-${Date.now()}@example.com`,
        password_hash: 'x',
      });

      try {
        await acceptSuggestions(otherId, noteId, {});
        expect.fail('expected a 403');
      } catch (error) {
        expect(error.statusCode).to.equal(403);
        expect(error.code).to.equal('NOTE_FORBIDDEN');
      }
    });
  });

  describe('dismissSuggestions', function () {
    it('clears suggestions and leaves applied tags alone', async function () {
      const { userId, noteId } = await seed({ aiTags: ['planning'] });
      const [tagId] = await db('tags').insert({ user_id: userId, name: 'applied' });
      await db('note_tags').insert({ note_id: noteId, tag_id: tagId });

      const note = await dismissSuggestions(userId, noteId);

      expect(note.aiSuggestions.status).to.equal('disabled');
      expect(note.aiSuggestions.tags).to.deep.equal([]);
      expect(note.aiSuggestions.title).to.equal('');
      const applied = await aiRepository.listTags(noteId);
      expect(applied.map((tag) => tag.name)).to.deep.equal(['applied']);
    });
  });
});
