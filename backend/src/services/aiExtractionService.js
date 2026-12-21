import sanitizeHtml from 'sanitize-html';

import aiPrompts from '../config/aiPrompts.js';
import { db } from '../config/db.js';
import projectRepository from '../repositories/projectRepository.js';
import { AppError } from '../utils/AppError.js';
import aiPlatform from './aiPlatform.js';
import inboxService from './inboxService.js';
import llmClient from './llmClient.js';
import localAi from './localAi.js';
import taskService from './taskService.js';

const ALLOWED_NOTE_HTML = {
  allowedTags: ['h2', 'h3', 'p', 'ul', 'ol', 'li', 'strong', 'em', 'br', 'blockquote'],
  allowedAttributes: {},
};
const PRIORITIES = new Set(['none', 'low', 'medium', 'high', 'urgent']);

function sanitizeOrganizedHtml(value) {
  return sanitizeHtml(String(value ?? ''), ALLOWED_NOTE_HTML).trim();
}

function cleanString(value, max = 500) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizePriority(value, fallback = 'medium') {
  const candidate = String(value ?? '').toLowerCase();
  return PRIORITIES.has(candidate) ? candidate : fallback;
}

function normalizeDueDate(value) {
  if (!value) return null;
  const text = String(value).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function normalizeTaskItems(items) {
  if (!Array.isArray(items)) return [];
  const output = [];
  const seen = new Set();
  for (const raw of items.slice(0, 20)) {
    const title = cleanString(raw?.title, 200).replace(/[.;]+$/, '');
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push({
      title,
      description: cleanString(raw?.description, 1000),
      priority: normalizePriority(raw?.priority),
      dueDate: normalizeDueDate(raw?.dueDate ?? raw?.due_date),
      sourceQuote: cleanString(raw?.sourceQuote ?? raw?.source_quote, 300),
    });
  }
  return output;
}

function normalizeStringList(value, max = 20) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => cleanString(item, 240)).filter(Boolean))].slice(0, max);
}

async function ownedNoteForAi(userId, noteId) {
  const note = await db('notes').where({ id: noteId, user_id: userId }).whereNull('deleted_at').first();
  if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  if (note.lock_password_hash) {
    throw new AppError('Locked notes are excluded from AI features.', 403, 'NOTE_LOCKED');
  }
  return note;
}

function noteTextForAi(note) {
  const withBreaks = String(note.content ?? '').replace(
    /<\/(?:p|div|li|h[1-6]|blockquote|pre|tr)>|<br\s*\/?>/gi,
    '\n',
  );
  const lines = sanitizeHtml(withBreaks, { allowedTags: [], allowedAttributes: {} })
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return `${note.title ? `${note.title}\n` : ''}${lines.join('\n')}`.trim();
}

export async function resolveSourceText(userId, payload) {
  if (payload.noteId) {
    const note = await ownedNoteForAi(userId, payload.noteId);
    return {
      type: 'note',
      id: note.id,
      title: note.title || `Note #${note.id}`,
      text: noteTextForAi(note),
    };
  }
  if (payload.transcriptId) {
    const transcript = await db('transcripts')
      .where({ id: payload.transcriptId, user_id: userId })
      .first();
    if (!transcript) throw new AppError('Transcript not found', 404, 'TRANSCRIPT_NOT_FOUND');
    if (transcript.note_id) await ownedNoteForAi(userId, transcript.note_id);
    const text = `${transcript.title ? `${transcript.title}\n` : ''}${transcript.content ?? ''}`.trim();
    if (!text) throw new AppError('This transcript has no text yet.', 422, 'NO_TRANSCRIPT_TEXT');
    return { type: 'transcript', id: transcript.id, title: transcript.title || 'Transcript', text, row: transcript };
  }
  if (payload.attachmentId) {
    const row = await db('attachment_texts as at')
      .join('note_attachments as na', 'na.id', 'at.attachment_id')
      .join('notes as n', 'n.id', 'na.note_id')
      .select(
        'at.attachment_id as id',
        'at.content',
        'at.page_count',
        'na.original_name as title',
        'n.id as note_id',
        'n.lock_password_hash',
        'n.user_id as owner_id',
      )
      .where('at.attachment_id', payload.attachmentId)
      .where('at.user_id', userId)
      .where('n.user_id', userId)
      .whereNull('n.deleted_at')
      .first();
    if (!row) throw new AppError('File text not found', 404, 'ATTACHMENT_TEXT_NOT_FOUND');
    if (row.lock_password_hash) {
      throw new AppError('Locked notes are excluded from AI features.', 403, 'NOTE_LOCKED');
    }
    const text = `${row.title ? `${row.title}\n` : ''}${row.content ?? ''}`.trim();
    if (!text) throw new AppError('Extract the document text first.', 422, 'NO_DOCUMENT_TEXT');
    return { type: 'attachment', id: row.id, title: row.title || 'Document', text };
  }
  if (payload.text) {
    const text = String(payload.text).trim();
    if (!text) throw new AppError('Provide some text, a note, transcript or file.', 400, 'VALIDATION_ERROR');
    return { type: 'text', id: null, title: 'Pasted text', text };
  }
  throw new AppError('Choose a note, transcript, file or paste some text.', 400, 'VALIDATION_ERROR');
}

function publicSource(source) {
  return { type: source.type, id: source.id, title: source.title };
}

export const aiExtractionService = {
  async extractTasks(userId, payload) {
    const source = await resolveSourceText(userId, payload);
    const input = { text: source.text.slice(0, 30000) };
    const local = (value) => ({ items: normalizeTaskItems(localAi.extractTasks(value.text)) });
    const remote = async (value, { model }) => {
      const raw = await llmClient.chat({
        messages: aiPrompts.extractTasksMessages(value),
        model,
        jsonMode: true,
        temperature: 0.1,
      });
      const parsed = aiPlatform.parseJsonLoose(raw);
      if (!parsed || !Array.isArray(parsed.items)) {
        throw new AppError('The AI provider returned unreadable tasks. Please try again.', 502, 'AI_PROVIDER_ERROR');
      }
      return { items: normalizeTaskItems(parsed.items) };
    };
    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'extract_tasks',
      input: { ...input, sourceType: source.type, sourceId: source.id },
      local,
      remote,
    });
    return {
      items: result.items,
      source: publicSource(source),
      meta,
      notice: 'Review the tasks first — nothing is added to your tasks or inbox until you choose.',
    };
  },

  async meetingSummary(userId, payload) {
    const source = await resolveSourceText(userId, payload);
    const input = { text: source.text.slice(0, 30000) };
    const normalize = (value) => ({
      summary: cleanString(value?.summary, 2000) || 'No meeting summary could be generated.',
      attendees: normalizeStringList(value?.attendees, 30),
      decisions: normalizeStringList(value?.decisions, 20),
      actionItems: normalizeTaskItems(value?.actionItems ?? value?.action_items),
      keyPoints: normalizeStringList(value?.keyPoints ?? value?.key_points, 12),
    });
    const local = (value) => normalize(localAi.meetingSummary(value.text));
    const remote = async (value, { model }) => {
      const raw = await llmClient.chat({
        messages: aiPrompts.meetingSummaryMessages(value),
        model,
        jsonMode: true,
        temperature: 0.1,
      });
      const parsed = aiPlatform.parseJsonLoose(raw);
      if (!parsed || typeof parsed.summary !== 'string') {
        throw new AppError('The AI provider returned an unreadable meeting summary.', 502, 'AI_PROVIDER_ERROR');
      }
      return normalize(parsed);
    };
    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'meeting_summary',
      input,
      local,
      remote,
    });
    return { ...result, source: publicSource(source), meta };
  },

  async organize(userId, payload) {
    const source = await resolveSourceText(userId, payload);
    const input = { text: source.text.slice(0, 30000) };
    const local = (value) => {
      const draft = localAi.organizeNotes(value.text);
      return { title: draft.title, content: sanitizeOrganizedHtml(draft.content) };
    };
    const remote = async (value, { model }) => {
      const raw = await llmClient.chat({
        messages: aiPrompts.organizeMessages(value),
        model,
        jsonMode: true,
        temperature: 0.2,
      });
      const parsed = aiPlatform.parseJsonLoose(raw);
      if (!parsed || typeof parsed.content !== 'string') {
        throw new AppError('The AI provider returned an unreadable organised note.', 502, 'AI_PROVIDER_ERROR');
      }
      const fallback = local(value);
      return {
        title: cleanString(parsed.title, 160) || fallback.title,
        content: sanitizeOrganizedHtml(parsed.content) || fallback.content,
      };
    };
    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'organize_notes',
      input,
      local,
      remote,
    });
    return {
      title: result.title,
      content: result.content,
      source: publicSource(source),
      meta,
      notice: 'Preview only — save it as a new note from the editor or AI Studio when you are happy with it.',
    };
  },

  async audioSummary(userId, payload) {
    const source = await resolveSourceText(userId, { transcriptId: payload.transcriptId });
    const input = { text: source.text.slice(0, 30000) };
    const local = (value) => {
      const summary = localAi.audioSummary(value.text);
      return {
        summary: cleanString(summary.summary, 2000),
        keyPoints: normalizeStringList(summary.keyPoints, 10),
        actionItems: normalizeTaskItems(summary.actionItems),
        speakers: normalizeStringList(summary.speakers, 20),
      };
    };
    const remote = async (value, { model }) => {
      const raw = await llmClient.chat({
        messages: aiPrompts.audioSummaryMessages(value),
        model,
        jsonMode: true,
        temperature: 0.1,
      });
      const parsed = aiPlatform.parseJsonLoose(raw);
      if (!parsed || typeof parsed.summary !== 'string') {
        throw new AppError('The AI provider returned an unreadable audio summary.', 502, 'AI_PROVIDER_ERROR');
      }
      return {
        summary: cleanString(parsed.summary, 2000),
        keyPoints: normalizeStringList(parsed.keyPoints, 10),
        actionItems: normalizeTaskItems(parsed.actionItems),
        speakers: normalizeStringList(parsed.speakers, 20),
      };
    };
    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'audio_summary',
      input,
      local,
      remote,
    });
    return { ...result, source: publicSource(source), meta };
  },

  async applyExtractedTasks(userId, payload) {
    const destination = payload.destination;
    if (!['tasks', 'inbox'].includes(destination)) {
      throw new AppError('Destination must be tasks or inbox.', 400, 'VALIDATION_ERROR');
    }
    let noteId = null;
    if (payload.noteId) {
      const note = await ownedNoteForAi(userId, payload.noteId);
      noteId = note.id;
    }
    let projectId = null;
    if (payload.projectId) {
      if (destination === 'inbox') {
        throw new AppError('Inbox captures cannot be placed in a project yet.', 400, 'VALIDATION_ERROR');
      }
      const project = await projectRepository.findByIdForUser(payload.projectId, userId);
      if (!project) throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
      projectId = project.id;
    }

    const items = normalizeTaskItems(payload.items);
    if (items.length === 0) {
      throw new AppError('Add at least one valid task title.', 400, 'VALIDATION_ERROR');
    }

    const created = [];
    for (const item of items) {
      if (destination === 'tasks') {
        const task = await taskService.create(userId, {
          title: item.title,
          description: item.description || (item.sourceQuote ? `From AI extraction: ${item.sourceQuote}` : ''),
          priority: item.priority === 'none' ? 'none' : item.priority,
          due_date: item.dueDate,
          note_id: noteId ?? undefined,
          project_id: projectId ?? undefined,
        });
        created.push({ kind: 'task', id: task.id, task });
      } else {
        const inbox = await inboxService.create(userId, {
          type: 'task',
          title: item.title,
          content: item.description || item.sourceQuote || '',
        });
        created.push({ kind: 'inbox', id: inbox.id, item: inbox });
      }
    }
    return { destination, count: created.length, created };
  },
};

export default aiExtractionService;
