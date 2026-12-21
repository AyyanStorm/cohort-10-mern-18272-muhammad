import sanitizeHtml from 'sanitize-html';

import aiPrompts from '../config/aiPrompts.js';
import { AppError } from '../utils/AppError.js';
import aiPlatform from './aiPlatform.js';
import llmClient from './llmClient.js';
import localAi from './localAi.js';

const ALLOWED_DRAFT_HTML = {
  allowedTags: ['h2', 'h3', 'p', 'ul', 'ol', 'li', 'strong', 'em', 'br', 'blockquote'],
  allowedAttributes: {},
};

function sanitizeDraftHtml(html) {
  return sanitizeHtml(String(html ?? ''), ALLOWED_DRAFT_HTML).trim();
}

function localWriting(input) {
  const result = localAi.applyWritingAction(input);
  if (result && typeof result === 'object' && result.needsProvider) {
    throw new AppError(
      'Translation needs a configured AI provider. Configure AI_PROVIDER_API_KEY or choose another action.',
      503,
      'AI_PROVIDER_REQUIRED',
    );
  }
  return String(result ?? '').trim();
}

async function remoteWriting(input, { model }) {
  const text = await llmClient.chat({
    messages: aiPrompts.writingMessages(input),
    model,
    jsonMode: false,
    temperature: 0.2,
  });
  return String(text ?? '').trim();
}

export const writingAssistantService = {
  async writing(userId, payload) {
    const input = {
      action: payload.action,
      text: payload.text,
      tone: payload.tone ?? 'professional',
      language: payload.language ?? 'english',
      instruction: payload.instruction ?? '',
    };
    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'writing',
      input,
      local: localWriting,
      remote: remoteWriting,
    });
    return {
      action: input.action,
      tone: input.tone,
      language: input.language,
      suggestion: result,
      meta,
      notice: 'This is a suggestion only — your note is changed only when you apply it.',
    };
  },

  async generateNoteDraft(userId, payload) {
    const input = { prompt: payload.prompt, title: payload.title ?? '' };
    const local = (value) => localAi.generateOutline(value.prompt, value.title);
    const remote = async (value, { model }) => {
      const raw = await llmClient.chat({
        messages: aiPrompts.outlineMessages(value),
        model,
        jsonMode: true,
        temperature: 0.3,
      });
      const parsed = aiPlatform.parseJsonLoose(raw);
      if (!parsed || typeof parsed.content !== 'string') {
        throw new AppError('The AI provider returned an unreadable draft. Please try again.', 502, 'AI_PROVIDER_ERROR');
      }
      return {
        title: String(parsed.title || value.title || localAi.firstMeaningfulTitle(value.prompt)).slice(0, 160),
        content: sanitizeDraftHtml(parsed.content) || localAi.generateOutline(value.prompt, value.title).content,
      };
    };
    const { result, meta } = await aiPlatform.runAi({
      userId,
      feature: 'note_draft',
      input,
      local: (value) => {
        const draft = local(value);
        return { title: draft.title, content: sanitizeDraftHtml(draft.content) };
      },
      remote,
    });
    return {
      draft: { title: result.title, content: result.content },
      meta,
      notice: 'Draft preview only — nothing has been saved to your notes yet.',
    };
  },
};

export default writingAssistantService;
