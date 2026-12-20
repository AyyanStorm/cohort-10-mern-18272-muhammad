import { readFile } from 'node:fs/promises';
import path from 'node:path';

import documentRepository from '../repositories/documentRepository.js';
import noteRepository from '../repositories/noteRepository.js';
import transcriptRepository from '../repositories/transcriptRepository.js';
import storageProvider from '../storage/index.js';
import { AppError } from '../utils/AppError.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import transcriptionProvider from './transcriptionProvider.js';
import { logger } from '../config/logger.js';

async function ensureNote(userId, noteId) {
  const note = await noteRepository.findById(noteId);
  if (!note || note.user_id !== userId) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  const workspaceId = currentWorkspaceId();
  if (workspaceId && note.workspace_id !== undefined && note.workspace_id !== null && Number(note.workspace_id) !== Number(workspaceId)) {
    throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  }
  return note;
}

async function ensureAttachment(userId, attachmentId) {
  const row = await documentRepository.findAttachment(attachmentId, userId);
  if (!row) throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
  const note = await ensureNote(userId, row.note_id);
  return { row, note };
}

function cleanSegments(segments) {
  if (!Array.isArray(segments)) return [];
  return segments.map((segment) => ({
    start: Number(segment.start ?? 0),
    end: Number(segment.end ?? 0),
    speaker: segment.speaker ? String(segment.speaker).trim().slice(0, 80) : null,
    text: String(segment.text ?? '').trim(),
  }));
}

export const transcriptService = {
  async list(userId, query = {}) {
    const transcripts = await transcriptRepository.listForUser(userId, {
      q: query.q ? String(query.q).trim().slice(0, 120) : undefined,
      noteId: query.note_id ? Number(query.note_id) : undefined,
    });
    return { transcripts };
  },

  async forAttachment(userId, attachmentId) {
    await ensureAttachment(userId, attachmentId);
    return { transcript: await transcriptRepository.findForAttachment(attachmentId, userId) };
  },

  async create(userId, payload) {
    let noteId = payload.note_id ?? null;
    let attachmentId = payload.attachment_id ?? null;
    if (!attachmentId && !noteId) throw new AppError('An attachment_id or note_id is required', 400, 'VALIDATION_ERROR');
    if (attachmentId) {
      const { row } = await ensureAttachment(userId, attachmentId);
      if (!String(row.mime_type).startsWith('audio/')) throw new AppError('Transcripts can be attached to audio files only', 400, 'NOT_AUDIO');
      noteId = row.note_id;
    } else {
      await ensureNote(userId, noteId);
    }
    const data = {
      noteId,
      attachmentId,
      title: String(payload.title ?? '').trim().slice(0, 160),
      language: payload.language || 'en',
      content: String(payload.content ?? '').trim(),
      segments: cleanSegments(payload.segments ?? []),
      durationSeconds: payload.duration_seconds ?? null,
      provider: 'manual',
      status: 'ready',
    };
    if (attachmentId) {
      const existing = await transcriptRepository.findForAttachment(attachmentId, userId);
      if (existing) {
        const transcript = await transcriptRepository.update(existing.id, userId, {
          title: data.title,
          language: data.language,
          content: data.content,
          segments: data.segments,
          durationSeconds: data.durationSeconds,
        });
        return { transcript, created: false };
      }
    }
    const transcript = await transcriptRepository.create({ userId, ...data });
    return { transcript, created: true };
  },

  async update(userId, transcriptId, payload) {
    const existing = await transcriptRepository.findById(transcriptId, userId);
    if (!existing) throw new AppError('Transcript not found', 404, 'TRANSCRIPT_NOT_FOUND');
    const patch = {};
    if (payload.title !== undefined) patch.title = String(payload.title ?? '').trim().slice(0, 160);
    if (payload.language !== undefined) patch.language = payload.language || 'en';
    if (payload.content !== undefined) patch.content = String(payload.content ?? '').trim();
    if (payload.segments !== undefined) patch.segments = cleanSegments(payload.segments);
    if (payload.duration_seconds !== undefined) patch.durationSeconds = payload.duration_seconds;
    const transcript = await transcriptRepository.update(transcriptId, userId, patch);
    return { transcript };
  },

  async remove(userId, transcriptId) {
    const existing = await transcriptRepository.findById(transcriptId, userId);
    if (!existing) throw new AppError('Transcript not found', 404, 'TRANSCRIPT_NOT_FOUND');
    await transcriptRepository.remove(transcriptId, userId);
    return { id: transcriptId };
  },

  async transcribe(userId, transcriptId, payload = {}) {
    const existing = await transcriptRepository.findById(transcriptId, userId);
    if (!existing) throw new AppError('Transcript not found', 404, 'TRANSCRIPT_NOT_FOUND');
    if (!existing.attachmentId) throw new AppError('Link an audio attachment before transcribing', 400, 'TRANSCRIPT_NO_AUDIO');
    const { row } = await ensureAttachment(userId, existing.attachmentId);
    const target = storageProvider.serveTarget(row.file_path);
    const buffer = await readFile(path.join(target.rootDir, target.filename));
    const result = await transcriptionProvider.transcribe({
      buffer,
      filename: row.original_name || target.filename,
      mimeType: row.mime_type,
      language: payload.language || existing.language || '',
    });
    const transcript = await transcriptRepository.update(transcriptId, userId, {
      provider: result.provider,
      status: 'ready',
      language: result.language || existing.language || 'en',
      durationSeconds: result.durationSeconds ?? existing.durationSeconds,
      content: result.content || existing.content,
      segments: result.segments?.length ? result.segments : existing.segments,
    });
    logger.info({ event: 'transcript.transcribed', userId, transcriptId, provider: result.provider }, 'transcript generated');
    return { transcript };
  },
};

export default transcriptService;
