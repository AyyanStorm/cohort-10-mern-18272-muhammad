import sanitizeHtml from 'sanitize-html';

import aiPrompts from '../config/aiPrompts.js';
import { db } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { toPlainText } from '../utils/plainText.js';
import aiIndexService from './aiIndexService.js';
import aiPlatform from './aiPlatform.js';
import llmClient from './llmClient.js';
import localAi from './localAi.js';

function noteChunksFromIndex(rows) {
  return rows
    .filter((row) => row.sourceType === 'note' && row.noteId)
    .map((row) => ({
      id: row.id,
      noteId: row.noteId,
      title: row.title,
      chunkIndex: row.chunkIndex,
      content: row.content,
      embedding: row.embedding,
    }));
}

async function ownedNoteOrThrow(userId, noteId) {
  const note = await db('notes')
    .where({ id: noteId, user_id: userId })
    .whereNull('deleted_at')
    .first();
  if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  if (note.lock_password_hash) {
    throw new AppError('Locked notes are excluded from AI features.', 403, 'NOTE_LOCKED');
  }
  return note;
}

async function loadOwnedNotes(userId) {
  return db('notes')
    .where({ user_id: userId })
    .whereNull('deleted_at')
    .whereNull('lock_password_hash')
    .select('id', 'title', 'content', 'folder_id', 'updated_at');
}

export const aiRetrievalService = {
  async semanticSearch(userId, { q, limit = 8 }) {
    await aiIndexService.rebuildIndex(userId);
    const chunks = noteChunksFromIndex(await aiIndexService.loadIndexedChunks(userId));
    const ranked = localAi.rankChunks(q, chunks, { limit: Math.max(limit * 2, 10) });
    const byNote = new Map();
    for (const chunk of ranked) {
      const current = byNote.get(chunk.noteId);
      if (!current) {
        byNote.set(chunk.noteId, {
          noteId: chunk.noteId,
          title: chunk.title,
          snippet: chunk.content.slice(0, 260),
          score: chunk.score,
          matchedChunks: 1,
        });
      } else {
        current.matchedChunks += 1;
        if (chunk.score > current.score) {
          current.score = chunk.score;
          current.snippet = chunk.content.slice(0, 260);
        }
      }
    }
    const results = [...byNote.values()]
      .sort((a, b) => b.score - a.score || a.noteId - b.noteId)
      .slice(0, limit);
    return {
      query: q,
      results,
      total: results.length,
      mode: 'hybrid-local',
      notice: 'Semantic search only looks at notes in your own workspace and skips locked notes.',
    };
  },

  async askNotes(userId, question) {
    await aiIndexService.rebuildIndex(userId);
    const chunks = noteChunksFromIndex(await aiIndexService.loadIndexedChunks(userId));
    const ranked = localAi.rankChunks(question, chunks, { limit: 5 });
    if (!ranked.length) {
      return {
        question,
        answer: "I couldn't find anything relevant in your notes for that question.",
        citations: [],
        meta: {
          feature: 'ask_notes',
          provider: 'local',
          model: 'memospace-local-v1',
          local: true,
          cached: false,
          usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0 },
          latencyMs: 0,
        },
      };
    }

    const input = {
      question,
      chunks: ranked.map((chunk) => ({
        noteId: chunk.noteId,
        title: chunk.title,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
      })),
    };
    const allowed = new Map(ranked.map((chunk) => [chunk.noteId, chunk]));
    const local = () => localAi.askNotes(input.question, ranked);
    const remote = async (value, { model }) => {
      const raw = await llmClient.chat({
        messages: aiPrompts.askNotesMessages(value),
        model,
        jsonMode: true,
        temperature: 0.1,
      });
      const parsed = aiPlatform.parseJsonLoose(raw);
      if (!parsed || typeof parsed.answer !== 'string') {
        throw new AppError('The AI provider returned an unreadable answer. Please try again.', 502, 'AI_PROVIDER_ERROR');
      }
      const indexes = Array.isArray(parsed.citationIndexes) ? parsed.citationIndexes : [];
      const citations = [];
      const seen = new Set();
      for (const rawIndex of indexes) {
        const index = Number(rawIndex) - 1;
        const context = value.chunks[index];
        if (!context || !allowed.has(context.noteId) || seen.has(context.noteId)) continue;
        seen.add(context.noteId);
        citations.push({
          noteId: context.noteId,
          title: context.title,
          snippet: String(context.content ?? '').slice(0, 260),
          chunkIndex: context.chunkIndex,
          score: allowed.get(context.noteId).score,
        });
      }
      return { answer: parsed.answer.trim(), citations };
    };

    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'ask_notes',
      input,
      local,
      remote,
    });
    const citations = (result.citations ?? []).filter((citation) => allowed.has(citation.noteId));
    return {
      question,
      answer: result.answer,
      citations,
      meta,
      notice: 'Answers use only your own notes. Open a citation to check the source.',
    };
  },

  async relatedNotes(userId, noteId, limit = 5) {
    await ownedNoteOrThrow(userId, noteId);
    const notes = await loadOwnedNotes(userId);
    const target = notes.find((note) => Number(note.id) === Number(noteId));
    if (!target) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
    const prepared = notes.map((note) => ({ ...note, content: toPlainText(note.content) }));
    const related = localAi.similarNotes(prepared.find((note) => note.id === target.id), prepared, limit)
      .filter((item) => item.score >= 0.04);
    return {
      noteId: target.id,
      related,
      scanned: prepared.length,
      notice: 'Related notes are suggested from your own notes only.',
    };
  },

  async duplicates(userId, threshold = 0.62) {
    const notes = await loadOwnedNotes(userId);
    const prepared = notes.map((note) => ({ ...note, content: toPlainText(note.content) }));
    const pairs = localAi.findDuplicatePairs(prepared, threshold);
    return {
      threshold,
      scanned: prepared.length,
      pairs,
      notice: 'Duplicate candidates are pairs of your own notes with similar wording.',
    };
  },

  async organizeSuggestions(userId, noteId) {
    const note = await ownedNoteOrThrow(userId, noteId);
    const text = `${note.title ?? ''} ${toPlainText(note.content)}`;
    const [tags, folders] = await Promise.all([
      db('tags').where({ user_id: userId }).select('id', 'name'),
      db('folders').where({ user_id: userId }).select('id', 'name'),
    ]);
    const keywords = localAi.keywords(text, 10);
    const lowerText = text.toLowerCase();
    const tagSuggestions = [];
    for (const tag of tags) {
      if (lowerText.includes(String(tag.name).toLowerCase())) {
        tagSuggestions.push({ name: tag.name, existing: true });
      }
    }
    for (const keyword of keywords) {
      if (tagSuggestions.some((tag) => tag.name.toLowerCase() === keyword.word)) continue;
      if (tagSuggestions.some((tag) => tag.name.toLowerCase().includes(keyword.word))) continue;
      tagSuggestions.push({ name: keyword.word, existing: false });
      if (tagSuggestions.length >= 6) break;
    }
    const matchedFolder = folders.find((folder) => lowerText.includes(String(folder.name).toLowerCase()));
    return {
      noteId: note.id,
      title: note.title,
      tags: tagSuggestions.slice(0, 6),
      folder: matchedFolder ? matchedFolder.name : null,
      keywords: keywords.map((keyword) => keyword.word),
      notice: 'Suggestions are based on the note text and your existing tags and folders.',
    };
  },

  // Used only to keep the import surface explicit for future organiser actions.
  sanitizeSnippet(value) {
    return sanitizeHtml(String(value ?? ''), { allowedTags: [], allowedAttributes: {} }).trim();
  },
};

export default aiRetrievalService;
