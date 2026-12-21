import { db } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { toPlainText } from '../utils/plainText.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import localAi from './localAi.js';

// Local semantic index: deterministic hashed embeddings over note text,
// transcript text and extracted document text. Only the owner's current
// workspace is indexed, and locked notes are deliberately excluded so the AI
// never reads a lock-protected note.

const MAX_CHUNKS_PER_SOURCE = 60;

function embeddingJson(content) {
  const vector = localAi.embedText(content);
  // Locked note content is filtered before it reaches this function.
  return JSON.stringify(vector);
}

function workspaceIdFor(workspaceId) {
  return workspaceId ?? currentWorkspaceId() ?? null;
}

export async function rebuildIndex(userId, workspaceId = null) {
  const wid = workspaceIdFor(workspaceId);
  const counts = { notes: 0, transcripts: 0, documents: 0, chunks: 0, skippedLocked: 0 };

  const noteQuery = db('notes')
    .where({ user_id: userId })
    .whereNull('deleted_at')
    .select('id', 'title', 'content', 'lock_password_hash', 'updated_at');
  if (wid !== null) noteQuery.where('workspace_id', wid);
  const notes = await noteQuery;

  const transcriptQuery = db('transcripts')
    .where({ user_id: userId })
    .where('status', 'ready')
    .select('id', 'title', 'content', 'note_id', 'updated_at');
  if (wid !== null) transcriptQuery.where('workspace_id', wid);
  const transcripts = await transcriptQuery;

  const docQuery = db('attachment_texts')
    .join('note_attachments', 'note_attachments.id', 'attachment_texts.attachment_id')
    .join('notes', 'notes.id', 'note_attachments.note_id')
    .select(
      'attachment_texts.attachment_id as id',
      'note_attachments.original_name as title',
      'attachment_texts.content',
      'attachment_texts.page_count',
      'note_attachments.note_id',
      'notes.lock_password_hash',
      'attachment_texts.updated_at',
    )
    .where('attachment_texts.user_id', userId)
    .where('notes.user_id', userId)
    .whereNull('notes.deleted_at');
  if (wid !== null) {
    docQuery.where('attachment_texts.workspace_id', wid);
  }
  const documents = await docQuery;

  const lockedNoteIds = new Set(notes.filter((note) => note.lock_password_hash).map((note) => note.id));
  counts.skippedLocked = lockedNoteIds.size;

  const rows = [];
  for (const note of notes) {
    if (note.lock_password_hash) continue;
    const text = `${note.title ? `${note.title}\n` : ''}${toPlainText(note.content)}`.trim();
    if (!text) continue;
    const chunks = localAi.chunkText(text).slice(0, MAX_CHUNKS_PER_SOURCE);
    if (!chunks.length) continue;
    counts.notes += 1;
    chunks.forEach((chunk, chunkIndex) => {
      rows.push({
        user_id: userId,
        workspace_id: wid,
        source_type: 'note',
        source_id: note.id,
        chunk_index: chunkIndex,
        content: chunk.slice(0, 8000),
        embedding: embeddingJson(chunk),
        updated_at: note.updated_at ?? new Date(),
      });
    });
  }

  for (const transcript of transcripts) {
    if (transcript.note_id && lockedNoteIds.has(transcript.note_id)) continue;
    const text = `${transcript.title ? `${transcript.title}\n` : ''}${transcript.content ?? ''}`.trim();
    if (!text) continue;
    const chunks = localAi.chunkText(text).slice(0, MAX_CHUNKS_PER_SOURCE);
    if (!chunks.length) continue;
    counts.transcripts += 1;
    chunks.forEach((chunk, chunkIndex) => {
      rows.push({
        user_id: userId,
        workspace_id: wid,
        source_type: 'transcript',
        source_id: transcript.id,
        chunk_index: chunkIndex,
        content: chunk.slice(0, 8000),
        embedding: embeddingJson(chunk),
        updated_at: transcript.updated_at ?? new Date(),
      });
    });
  }

  for (const doc of documents) {
    if (doc.lock_password_hash) continue;
    const text = `${doc.title ? `${doc.title}\n` : ''}${doc.content ?? ''}`.trim();
    if (!text) continue;
    const chunks = localAi.chunkText(text).slice(0, MAX_CHUNKS_PER_SOURCE);
    if (!chunks.length) continue;
    counts.documents += 1;
    chunks.forEach((chunk, chunkIndex) => {
      rows.push({
        user_id: userId,
        workspace_id: wid,
        source_type: 'document',
        source_id: doc.id,
        chunk_index: chunkIndex,
        content: chunk.slice(0, 8000),
        embedding: embeddingJson(chunk),
        updated_at: doc.updated_at ?? new Date(),
      });
    });
  }

  await db.transaction(async (trx) => {
    const deleteQuery = trx('ai_embeddings').where({ user_id: userId });
    if (wid !== null) deleteQuery.where('workspace_id', wid);
    await deleteQuery.del();
    const batchSize = 100;
    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      if (batch.length) await trx('ai_embeddings').insert(batch);
    }
  });
  counts.chunks = rows.length;
  return counts;
}

export async function getIndexSummary(userId, workspaceId = null) {
  const wid = workspaceIdFor(workspaceId);
  const query = db('ai_embeddings').where({ user_id: userId });
  if (wid !== null) query.where('workspace_id', wid);
  const rows = await query
    .select('source_type')
    .countDistinct({ sources: 'source_id' })
    .count({ chunks: 'id' })
    .groupBy('source_type');
  const summary = {
    notes: { sources: 0, chunks: 0 },
    transcripts: { sources: 0, chunks: 0 },
    documents: { sources: 0, chunks: 0 },
  };
  for (const row of rows) {
    const key = row.source_type === 'note' ? 'notes' : row.source_type === 'transcript' ? 'transcripts' : 'documents';
    summary[key] = { sources: Number(row.sources ?? 0), chunks: Number(row.chunks ?? 0) };
  }
  return summary;
}

export async function loadIndexedChunks(userId, { workspaceId = null } = {}) {
  const wid = workspaceIdFor(workspaceId);
  const query = db('ai_embeddings as e')
    .leftJoin('notes as n', function joinNote() {
      this.on('n.id', '=', db.raw('CASE WHEN e.source_type = ? THEN e.source_id END', ['note']));
    })
    .select(
      'e.id',
      'e.source_type',
      'e.source_id',
      'e.chunk_index',
      'e.content',
      'e.embedding',
      'n.title as note_title',
    )
    .where('e.user_id', userId);
  if (wid !== null) query.where('e.workspace_id', wid);
  const rows = await query;
  return rows.map((row) => ({
    id: row.id,
    sourceType: row.source_type,
    sourceId: row.source_id,
    noteId: row.source_type === 'note' ? row.source_id : null,
    title: row.note_title ?? (row.source_type === 'transcript' ? 'Audio transcript' : 'Document'),
    chunkIndex: row.chunk_index,
    content: row.content,
    embedding: JSON.parse(row.embedding),
  }));
}

export async function ensureIndex(userId, { workspaceId = null, minChunks = 1 } = {}) {
  const summary = await getIndexSummary(userId, workspaceId);
  const total = summary.notes.chunks + summary.transcripts.chunks + summary.documents.chunks;
  if (total >= minChunks) return { rebuilt: false, summary };
  const counts = await rebuildIndex(userId, workspaceId);
  return { rebuilt: true, counts, summary: await getIndexSummary(userId, workspaceId) };
}

export function assertOwnedNote(note) {
  if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  return note;
}

export default {
  rebuildIndex,
  getIndexSummary,
  loadIndexedChunks,
  ensureIndex,
  assertOwnedNote,
};
