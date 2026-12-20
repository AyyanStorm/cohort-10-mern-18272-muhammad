import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import env from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const execFileAsync = promisify(execFile);

function providerName() {
  const configured = String(env.transcription.provider || 'auto').toLowerCase();
  if (configured === 'openai') return 'openai';
  if (configured === 'local') return 'local';
  if (configured === 'none') return 'none';
  if (env.transcription.enabled && env.transcription.apiKey) return 'openai';
  return 'local';
}

export function transcriptionStatus() {
  const provider = providerName();
  if (provider === 'openai') {
    const configured = Boolean(env.transcription.enabled && env.transcription.apiKey);
    return {
      provider: 'openai',
      configured,
      available: configured,
      reason: configured ? 'Configured via server transcription provider' : 'Set TRANSCRIPTION_ENABLED=true and TRANSCRIPTION_API_KEY on the server',
    };
  }
  if (provider === 'local') {
    return {
      provider: 'local',
      configured: false,
      available: false,
      reason: 'No local Whisper binary/model is configured on this server. Configure an API provider or add transcripts manually.',
    };
  }
  return { provider: 'none', configured: false, available: false, reason: 'Transcription is disabled' };
}

export async function transcribeAudio({ buffer, filename = 'audio.mp3', mimeType = 'audio/mpeg', language = '' }) {
  const provider = providerName();
  if (provider === 'openai') {
    if (!env.transcription.enabled || !env.transcription.apiKey) {
      throw new AppError('Transcription provider is not configured on this server', 503, 'TRANSCRIPTION_UNAVAILABLE');
    }
    try {
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: mimeType }), filename);
      form.append('model', env.transcription.model);
      form.append('response_format', 'verbose_json');
      if (language || env.transcription.language) form.append('language', language || env.transcription.language);
      const response = await fetch(`${env.transcription.apiBaseUrl.replace(/\/$/, '')}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.transcription.apiKey}` },
        body: form,
      });
      if (!response.ok) {
        throw new AppError(`Transcription service returned ${response.status}`, 502, 'TRANSCRIPTION_FAILED');
      }
      const data = await response.json();
      const segments = Array.isArray(data.segments)
        ? data.segments.map((segment) => ({
            start: Number(segment.start ?? 0),
            end: Number(segment.end ?? 0),
            speaker: segment.speaker || null,
            text: String(segment.text ?? '').trim(),
          }))
        : [];
      return { provider: 'openai', language: data.language || language || 'en', durationSeconds: data.duration ? Math.round(data.duration) : null, content: String(data.text ?? '').trim(), segments };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError('Transcription request failed', 502, 'TRANSCRIPTION_FAILED');
    }
  }
  if (provider === 'local') {
    try {
      const model = process.env.WHISPER_MODEL || 'base';
      const { stdout } = await execFileAsync('whisper', [filename, '--model', model, '--output_format', 'json', '--language', language || env.transcription.language || 'en'], { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 });
      const parsed = JSON.parse(stdout);
      const segments = Array.isArray(parsed.segments) ? parsed.segments.map((segment) => ({ start: Number(segment.start ?? 0), end: Number(segment.end ?? 0), speaker: segment.speaker || null, text: String(segment.text ?? '').trim() })) : [];
      return { provider: 'local', language: parsed.language || language || 'en', durationSeconds: parsed.duration ? Math.round(parsed.duration) : null, content: String(parsed.text ?? '').trim(), segments };
    } catch {
      throw new AppError('Local Whisper is not installed on this server', 503, 'TRANSCRIPTION_UNAVAILABLE');
    }
  }
  throw new AppError('Transcription is disabled', 503, 'TRANSCRIPTION_UNAVAILABLE');
}

export default { status: transcriptionStatus, transcribe: transcribeAudio };
