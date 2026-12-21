import env from '../config/env.js';
import { logger } from '../config/logger.js';
import aiRepository, { parseTags, toAiSuggestions } from '../repositories/aiRepository.js';
import { AppError } from '../utils/AppError.js';
import { toPlainText } from '../utils/plainText.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { aiSuggestionSchema } from '../validators/ai.js';
import { db } from '../config/db.js';
import { enqueue, registerHandler } from './jobQueue.js';
import settingsService from './settingsService.js';
import llmClient from './llmClient.js';

export const AI_JOB_TYPE = 'ai.tag';
export const MIN_PLAIN_TEXT_CHARS = 30;
export const MAX_PROMPT_CHARS = 4_000;
export const MAX_TITLE_CHARS = 50;
const MAX_LLM_ATTEMPTS = 2; // first try + one retry

// Models overshoot the length limit; shorten at a word boundary instead of
// burning the retry (and failing the note) over a few trailing characters.
function clampTitle(raw) {
  if (typeof raw !== 'string') return raw;
  const title = raw.trim();
  if (title.length <= MAX_TITLE_CHARS) return title;

  const cut = title.slice(0, MAX_TITLE_CHARS + 1);
  const lastSpace = cut.lastIndexOf(' ');
  const shortened =
    lastSpace > 20 ? cut.slice(0, lastSpace) : title.slice(0, MAX_TITLE_CHARS);

  return shortened.replace(/[\s,;:.\-–—]+$/, '').trim();
}

function parseModelJson(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

/**
 * Queue an enrichment job for a note, honouring the global switch and the
 * owner's personal preference. Returns true when a job was queued.
 */
export async function enqueueForNote(noteId, userId) {
  if (!env.ai.enabled) return false;
  const settings = await settingsService.getSettings();
  if (settings.ai_global_enabled === false) return false;

  const userEnabled = await aiRepository.isAiEnabledForUser(userId);
  if (!userEnabled) return false;

  // Per-user daily cap: count jobs already created today, not jobs that
  // succeeded, so a job that keeps failing cannot be retried forever either.
  const userRow = await db('users').where({ id: userId }).first('ai_daily_limit');
  const dailyLimit = userRow?.ai_daily_limit ?? settings.default_ai_daily_limit ?? env.ai.dailyLimitPerUser;
  const usedToday = await aiRepository.countJobsTodayForUser(userId, AI_JOB_TYPE);
  if (usedToday >= dailyLimit) {
    logger.warn(
      { event: 'ai.daily_cap_reached', userId, noteId, usedToday, limit: dailyLimit },
      'ai job skipped: daily limit reached',
    );
    return false;
  }

  await aiRepository.setStatus(noteId, 'pending');
  await enqueue(AI_JOB_TYPE, { noteId }, { userId });
  logger.info({ event: 'ai.enqueued', noteId, userId }, 'ai suggestions queued');
  return true;
}

/**
 * Job handler: produce and store suggestions for one note.
 * Never touches title, user tags or folder_id — those belong to the user.
 */
export async function handleAiTagJob(payload = {}) {
  const noteId = Number(payload?.noteId);
  if (!Number.isInteger(noteId) || noteId <= 0) {
    logger.warn({ event: 'ai.invalid_payload', payload }, 'ai job skipped: bad payload');
    return { status: 'skipped', reason: 'invalid payload' };
  }

  const note = await aiRepository.findNoteById(noteId);
  if (!note) {
    logger.warn({ event: 'ai.note_missing', noteId }, 'ai job skipped: note not found');
    return { status: 'skipped', reason: 'note not found' };
  }

  const plainText = toPlainText(note.content);
  if (plainText.length < MIN_PLAIN_TEXT_CHARS) {
    await aiRepository.setStatus(noteId, 'done');
    logger.info({ event: 'ai.skipped_short', noteId, chars: plainText.length }, 'ai job skipped: short note');
    return { status: 'done', reason: 'too short' };
  }

  const text = plainText.slice(0, MAX_PROMPT_CHARS);
  let lastError;

  for (let attempt = 1; attempt <= MAX_LLM_ATTEMPTS; attempt += 1) {
    try {
      const raw = await llmClient.suggestTags({ title: note.title, text });
      const parsed = parseModelJson(raw);

      if (!parsed) {
        throw new Error('model did not return JSON');
      }

      parsed.title = clampTitle(parsed.title);

      const { error, value } = aiSuggestionSchema.validate(parsed, { abortEarly: false });
      if (error) {
        throw new Error(`invalid suggestion payload: ${error.message}`);
      }

      await aiRepository.setSuggestion(noteId, value);
      logger.info({ event: 'ai.completed', noteId, attempt }, 'ai suggestions stored');
      return { status: 'done', attempt };
    } catch (error) {
      lastError = error;
      logger.warn(
        { event: 'ai.attempt_failed', noteId, attempt, err: error },
        'ai suggestion attempt failed',
      );
    }
  }

  await aiRepository.setStatus(noteId, 'failed');
  logger.error({ event: 'ai.failed', noteId, err: lastError }, 'ai suggestions permanently failed');
  return { status: 'failed', error: lastError?.message };
}

export function registerAiHandler() {
  return registerHandler(AI_JOB_TYPE, handleAiTagJob);
}

async function loadOwnedNote(noteId, userId) {
  const note = await aiRepository.findNoteById(noteId);
  if (!note) {
    throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  }
  if (note.user_id !== userId) {
    throw new AppError('You do not have access to this note', 403, 'NOTE_FORBIDDEN');
  }
  const workspaceId = currentWorkspaceId();
  if (
    workspaceId &&
    note.workspace_id !== undefined &&
    note.workspace_id !== null &&
    Number(note.workspace_id) !== Number(workspaceId)
  ) {
    throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  }
  return note;
}

function shapeNote(note) {
  return {
    id: note.id,
    user_id: note.user_id,
    title: note.title,
    content: note.content,
    created_at: note.created_at,
    updated_at: note.updated_at,
    aiSuggestions: toAiSuggestions(note),
  };
}

/**
 * Copy chosen suggestions onto the note. Tags are added, never replaced;
 * the folder is created when needed. The user's title is never modified.
 */
export async function acceptSuggestions(userId, noteId, { tags, folder } = {}) {
  await settingsService.assertAiEnabled();
  const note = await loadOwnedNote(noteId, userId);

  const suggested = parseTags(note.ai_tags);
  const chosenTags = Array.isArray(tags) && tags.length > 0 ? tags : suggested;
  const chosenFolder =
    typeof folder === 'string' && folder.trim() !== ''
      ? folder.trim()
      : (note.ai_folder_suggestion ?? '');

  for (const name of chosenTags) {
    const tagId = await aiRepository.ensureTag(userId, name);
    await aiRepository.attachTag(noteId, tagId);
  }

  if (chosenFolder) {
    const folderId = await aiRepository.ensureFolder(userId, chosenFolder);
    await aiRepository.setFolder(noteId, folderId);
  }

  logger.info(
    { event: 'ai.accepted', noteId, userId, tags: chosenTags.length, folder: chosenFolder || null },
    'ai suggestions accepted',
  );

  const updated = await aiRepository.findNoteById(noteId);
  return shapeNote(updated);
}

/**
 * Drop the suggestions for a note. Applied tags/folder stay untouched.
 */
export async function dismissSuggestions(userId, noteId) {
  await settingsService.assertAiEnabled();
  await loadOwnedNote(noteId, userId);

  await aiRepository.clearSuggestion(noteId);
  logger.info({ event: 'ai.dismissed', noteId, userId }, 'ai suggestions dismissed');

  const updated = await aiRepository.findNoteById(noteId);
  return shapeNote(updated);
}

/**
 * Re-run the analysis on demand — used by the "Suggest again" button after a
 * note has been dismissed, failed, or produced nothing. Returns the note plus
 * whether a job was actually queued (false when AI is off globally or for
 * this user, so the UI can explain it instead of spinning forever).
 */
export async function refreshSuggestions(userId, noteId) {
  await settingsService.assertAiEnabled();
  const note = await loadOwnedNote(noteId, userId);

  const queued = await enqueueForNote(noteId, userId);
  const updated = (await aiRepository.findNoteById(noteId)) ?? note;

  return { queued, note: shapeNote(updated) };
}

export default {
  enqueueForNote,
  handleAiTagJob,
  registerAiHandler,
  acceptSuggestions,
  dismissSuggestions,
  refreshSuggestions,
};
