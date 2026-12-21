import aiPrompts from '../config/aiPrompts.js';
import { db } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { toPlainText } from '../utils/plainText.js';
import aiIndexService from './aiIndexService.js';
import aiPlatform from './aiPlatform.js';
import llmClient from './llmClient.js';
import localAi from './localAi.js';

const MAX_PAGES = 14;

function clean(value, max = 500) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function parseCitations(value) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function toConversationDto(row) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    noteId: row.note_id,
    attachmentId: row.attachment_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toMessageDto(row) {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    citations: parseCitations(row.citations_json),
    createdAt: row.created_at,
  };
}

async function ownedConversationOrThrow(userId, conversationId) {
  const conversation = await db('ai_conversations').where({ id: conversationId, user_id: userId }).first();
  if (!conversation) throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  return conversation;
}

async function ownedNoteOrThrow(userId, noteId) {
  const note = await db('notes').where({ id: noteId, user_id: userId }).whereNull('deleted_at').first();
  if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  if (note.lock_password_hash) {
    throw new AppError('Locked notes are excluded from AI features.', 403, 'NOTE_LOCKED');
  }
  return note;
}

async function ownedAttachmentOrThrow(userId, attachmentId) {
  const attachment = await db('note_attachments as a')
    .join('notes as n', 'n.id', 'a.note_id')
    .where({ 'a.id': attachmentId, 'n.user_id': userId })
    .whereNull('n.deleted_at')
    .select('a.id', 'a.note_id', 'a.file_path', 'a.mime_type', 'n.lock_password_hash', 'n.title as note_title')
    .first();
  if (!attachment) throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
  if (attachment.lock_password_hash) {
    throw new AppError('Locked notes are excluded from AI features.', 403, 'NOTE_LOCKED');
  }
  const text = await db('attachment_texts').where({ attachment_id: attachmentId, user_id: userId }).first();
  if (!text || !String(text.content ?? '').trim()) {
    throw new AppError('This document has no extracted text to chat with yet.', 400, 'DOCUMENT_TEXT_MISSING');
  }
  return { attachment, text };
}

function pagesFromText(text, maxPages = MAX_PAGES) {
  const chunks = localAi.chunkText(String(text ?? ''), { size: 1400, overlap: 120 }).slice(0, maxPages);
  return chunks.map((content, index) => ({ page: index + 1, content }));
}

async function resolveScopePages(userId, conversation) {
  if (conversation.kind === 'note' && conversation.note_id) {
    const note = await ownedNoteOrThrow(userId, conversation.note_id);
    const text = `${note.title ?? ''}\n${toPlainText(note.content)}`.trim();
    if (!text) throw new AppError('This note has no text to chat with.', 400, 'NOTE_TEXT_MISSING');
    const pages = pagesFromText(text);
    return {
      pages,
      citations: (parsed) =>
        (parsed ?? []).map((pageNumber) => {
          const page = pages[Number(pageNumber) - 1];
          if (!page) return null;
          return {
            noteId: note.id,
            title: note.title || `Note #${note.id}`,
            page: page.page,
            snippet: page.content.slice(0, 220),
          };
        }).filter(Boolean),
      source: { kind: 'note', id: note.id, title: note.title || `Note #${note.id}` },
    };
  }

  if (conversation.kind === 'document' && conversation.attachment_id) {
    const { attachment, text } = await ownedAttachmentOrThrow(userId, conversation.attachment_id);
    const pages = pagesFromText(text.content, Math.min(MAX_PAGES, Number(text.page_count) || MAX_PAGES));
    return {
      pages,
      citations: (parsed) =>
        (parsed ?? []).map((pageNumber) => {
          const page = pages[Number(pageNumber) - 1];
          if (!page) return null;
          return {
            attachmentId: attachment.id,
            noteId: attachment.note_id,
            title: attachment.file_path.split('/').pop() || `Attachment #${attachment.id}`,
            page: page.page,
            snippet: page.content.slice(0, 220),
          };
        }).filter(Boolean),
      source: { kind: 'document', id: attachment.id, title: attachment.file_path.split('/').pop() },
    };
  }

  await aiIndexService.rebuildIndex(userId);
  const indexed = await aiIndexService.loadIndexedChunks(userId);
  return {
    pages: [],
    indexedChunks: indexed,
    citations: null,
    source: { kind: 'notes', id: null, title: 'Your notes' },
  };
}

async function answerInScope(userId, conversation, question, history) {
  if (conversation.kind === 'notes') {
    await aiIndexService.rebuildIndex(userId);
    const rows = await aiIndexService.loadIndexedChunks(userId);
    const chunks = rows
      .filter((row) => row.sourceType === 'note' && row.noteId)
      .map((row) => ({
        noteId: row.noteId,
        title: row.title || `Note #${row.noteId}`,
        chunkIndex: row.chunkIndex ?? 0,
        content: row.content ?? '',
      }));
    const ranked = localAi.rankChunks(question, chunks, { limit: 6 });
    if (!ranked.length) {
      return {
        answer: "I couldn't find anything relevant in your notes for that question.",
        citations: [],
        meta: {
          feature: 'document_chat',
          provider: 'local',
          model: 'memospace-local-v1',
          local: true,
          cached: false,
          usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0 },
          latencyMs: 0,
        },
      };
    }
    const pages = ranked.map((chunk, index) => ({
      page: index + 1,
      content: chunk.content,
      noteId: chunk.noteId,
      title: chunk.title,
    }));
    const allowed = new Map(ranked.map((chunk, index) => [index + 1, chunk]));
    const local = () => localAi.documentChat(question, pages);
    const remote = async (value, { model }) => {
      const raw = await llmClient.chat({
        messages: aiPrompts.documentChatMessages({ question: value.question, pages: value.pages, history }),
        model,
        jsonMode: true,
        temperature: 0.1,
      });
      const parsed = aiPlatform.parseJsonLoose(raw);
      if (!parsed || typeof parsed.answer !== 'string') {
        throw new AppError('The AI provider returned an unreadable answer. Please try again.', 502, 'AI_PROVIDER_ERROR');
      }
      const requested = Array.isArray(parsed.citationPages) ? parsed.citationPages : [];
      const citations = [];
      const seen = new Set();
      for (const rawPage of requested) {
        const pageNumber = Number(rawPage);
        const chunk = allowed.get(pageNumber);
        if (!chunk || seen.has(chunk.noteId)) continue;
        seen.add(chunk.noteId);
        citations.push({
          noteId: chunk.noteId,
          title: chunk.title,
          page: pageNumber,
          snippet: chunk.content.slice(0, 220),
        });
      }
      return { answer: parsed.answer.trim(), citations };
    };
    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'document_chat',
      input: { question, kind: 'notes', pages: pages.map((page) => ({ page: page.page, content: page.content.slice(0, 1600) })) },
      local,
      remote,
    });
    const mapped = (result.citations ?? [])
      .map((citation) => {
        const chunk = allowed.get(Number(citation.page));
        if (!chunk) return null;
        return {
          noteId: chunk.noteId,
          title: chunk.title,
          page: Number(citation.page),
          snippet: String(citation.excerpt ?? chunk.content ?? '').slice(0, 220),
        };
      })
      .filter(Boolean);
    return { answer: result.answer, citations: mapped, meta };
  }

  const scope = await resolveScopePages(userId, conversation);
  const local = () => localAi.documentChat(question, scope.pages);
  const remote = async (value, { model }) => {
    const raw = await llmClient.chat({
      messages: aiPrompts.documentChatMessages({ question: value.question, pages: value.pages, history }),
      model,
      jsonMode: true,
      temperature: 0.1,
    });
    const parsed = aiPlatform.parseJsonLoose(raw);
    if (!parsed || typeof parsed.answer !== 'string') {
      throw new AppError('The AI provider returned an unreadable answer. Please try again.', 502, 'AI_PROVIDER_ERROR');
    }
    return {
      answer: parsed.answer.trim(),
      citations: scope.citations(Array.isArray(parsed.citationPages) ? parsed.citationPages : []),
    };
  };
  const { result, meta } = await aiPlatform.runAi({
    userId,
    feature: 'document_chat',
    input: {
      question,
      kind: conversation.kind,
      sourceId: scope.source.id,
      pages: scope.pages.map((page) => ({ page: page.page, content: page.content.slice(0, 1600) })),
    },
    local,
    remote,
  });
  const citations = (result.citations ?? [])
    .map((citation) => {
      const built = scope.citations([citation.page])[0];
      if (!built) return null;
      return { ...built, snippet: String(citation.excerpt ?? built.snippet ?? '').slice(0, 220) };
    })
    .filter(Boolean);
  return { answer: result.answer, citations, meta };
}

export const aiChatService = {
  async createConversation(userId, payload = {}) {
    const noteId = payload.noteId ? Number(payload.noteId) : null;
    const attachmentId = payload.attachmentId ? Number(payload.attachmentId) : null;
    if (noteId && attachmentId) {
      throw new AppError('Choose either a note or a document, not both.', 400, 'VALIDATION_ERROR');
    }
    let kind = 'notes';
    let title = clean(payload.title, 160) || 'AI chat';
    let sourceTitle = '';
    if (noteId) {
      const note = await ownedNoteOrThrow(userId, noteId);
      kind = 'note';
      sourceTitle = note.title || `Note #${note.id}`;
    } else if (attachmentId) {
      const { attachment } = await ownedAttachmentOrThrow(userId, attachmentId);
      kind = 'document';
      sourceTitle = attachment.file_path.split('/').pop() || `Document #${attachment.id}`;
    }
    if (title === 'AI chat' && sourceTitle) title = sourceTitle.slice(0, 160);
    const [id] = await db('ai_conversations').insert({
      user_id: userId,
      workspace_id: null,
      kind,
      note_id: noteId,
      attachment_id: attachmentId,
      title,
    });
    const row = await db('ai_conversations').where({ id, user_id: userId }).first();
    return toConversationDto(row);
  },

  async listConversations(userId) {
    const rows = await db('ai_conversations')
      .where({ user_id: userId })
      .orderBy('updated_at', 'desc')
      .orderBy('id', 'desc')
      .limit(50);
    const items = [];
    for (const row of rows) {
      const count = await db('ai_messages').where({ conversation_id: row.id, user_id: userId }).count({ total: 'id' }).first();
      items.push({ ...toConversationDto(row), messageCount: Number(count?.total ?? 0) });
    }
    return { items };
  },

  async getConversation(userId, conversationId) {
    const conversation = await ownedConversationOrThrow(userId, conversationId);
    const messages = await db('ai_messages')
      .where({ conversation_id: conversation.id, user_id: userId })
      .orderBy('id', 'asc')
      .limit(200);
    return {
      conversation: toConversationDto(conversation),
      messages: messages.map(toMessageDto),
    };
  },

  async deleteConversation(userId, conversationId) {
    const deleted = await db('ai_conversations').where({ id: conversationId, user_id: userId }).del();
    if (!deleted) throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
  },

  async postMessage(userId, conversationId, { content }) {
    const question = clean(content, 2000);
    if (!question) throw new AppError('Write a question first.', 400, 'VALIDATION_ERROR');
    const conversation = await ownedConversationOrThrow(userId, conversationId);

    const existingCount = await db('ai_messages').where({ conversation_id: conversation.id, user_id: userId }).count({ total: 'id' }).first();
    const historyRows = await db('ai_messages')
      .where({ conversation_id: conversation.id, user_id: userId })
      .orderBy('id', 'desc')
      .limit(6);
    const history = historyRows.reverse().map((row) => ({ role: row.role, content: String(row.content).slice(0, 800) }));

    const [userMessageId] = await db('ai_messages').insert({
      conversation_id: conversation.id,
      user_id: userId,
      role: 'user',
      content: question,
    });

    try {
      const { answer, citations, meta } = await answerInScope(userId, conversation, question, history);
      const [assistantMessageId] = await db('ai_messages').insert({
        conversation_id: conversation.id,
        user_id: userId,
        role: 'assistant',
        content: answer,
        citations_json: JSON.stringify(citations ?? []),
      });
      const updates = { updated_at: db.fn.now() };
      if (Number(existingCount?.total ?? 0) === 0 && (!conversation.title || conversation.title === 'AI chat' || conversation.title === 'Note chat')) {
        updates.title = question.slice(0, 120);
      }
      await db('ai_conversations').where({ id: conversation.id, user_id: userId }).update(updates);
      const [assistantRow, userRow, refreshed] = await Promise.all([
        db('ai_messages').where({ id: assistantMessageId, user_id: userId }).first(),
        db('ai_messages').where({ id: userMessageId, user_id: userId }).first(),
        db('ai_conversations').where({ id: conversation.id, user_id: userId }).first(),
      ]);
      return {
        conversation: toConversationDto(refreshed),
        userMessage: toMessageDto(userRow),
        assistantMessage: toMessageDto(assistantRow),
        citations: citations ?? [],
        meta,
        notice: 'Answers use only the content in this conversation scope. Check the cited page or note before relying on it.',
      };
    } catch (err) {
      await db('ai_messages').where({ id: userMessageId, user_id: userId }).del();
      throw err;
    }
  },
};

export default aiChatService;
