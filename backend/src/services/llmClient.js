import env from '../config/env.js';
import { AppError } from '../utils/AppError.js';

// Thin wrapper over an OpenAI-compatible chat completion endpoint. Everything
// provider-specific lives here so swapping providers is a one-file change.
// The API key is read from env at call time and is never logged or returned.

const JSON_INSTRUCTION = `You label notes for a personal notes app.
Reply with ONLY a JSON object, no prose and no code fences:
{"title": string, "tags": string[], "folder": string}
Rules:
- "title": a short descriptive title that summarises what the note is about, based on its whole body — never a copy of the first sentence or opening words. Max 50 characters.
- "tags": 0-5 short lowercase labels; single words or hyphenated (e.g. "meeting-notes").
- "folder": a folder name max 50 characters, or "" when nothing fits.
- Never invent facts that are not in the note.`;

export const llmClient = {
  /**
   * Send chat messages to the provider and return the raw assistant content.
   * @param {{messages: Array<{role: string, content: string}>, model?: string, timeoutMs?: number}} options
   * @returns {Promise<string>}
   */
  async chat({
    messages,
    model = env.ai.model,
    timeoutMs = env.ai.timeoutMs,
    jsonMode = true,
    temperature = 0,
  }) {
    if (!env.ai.providerApiKey) {
      throw new AppError('AI provider is not configured', 503, 'AI_NOT_CONFIGURED');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${env.ai.apiBaseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.ai.providerApiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature,
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
          messages,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        // Body is not echoed: it can contain provider-side detail about the key.
        throw new Error(`LLM provider responded with HTTP ${response.status}`);
      }

      const body = await response.json();
      const content = body?.choices?.[0]?.message?.content;

      if (typeof content !== 'string' || content.trim() === '') {
        throw new Error('LLM provider returned no content');
      }

      return content;
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new Error(`LLM request timed out after ${timeoutMs}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  },

  /**
   * Ask for the structured note suggestion described in the product spec.
   * @param {{title: string, text: string}} input
   * @returns {Promise<string>} raw JSON string (validated by the caller)
   */
  async suggestTags({ title, text }) {
    return this.chat({
      messages: [
        { role: 'system', content: JSON_INSTRUCTION },
        {
          role: 'user',
          content: `Note title: ${title}\n\nNote body (plain text):\n${text}`,
        },
      ],
    });
  },
};

export default llmClient;
