import { htmlToMarkdown } from './markdown.js';
import { htmlToText } from './format.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function noteTitle(note) {
  const title = String(note?.title ?? '').trim();
  return title || 'Untitled note';
}

export function safeFilename(title, fallback = 'note') {
  const cleaned = Array.from(String(title ?? ''))
    .map((char) => (char.charCodeAt(0) < 32 ? '-' : char))
    .join('')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 80)
    .trim();
  return cleaned || fallback;
}

export function buildNoteMarkdown(note) {
  const body = htmlToMarkdown(note?.content || '').trim();
  return `# ${noteTitle(note)}\n\n${body}\n`;
}

export function buildNoteText(note) {
  const body = htmlToText(note?.content || '').trim();
  return `${noteTitle(note)}\n\n${body}\n`;
}

export function buildNoteHtml(note) {
  const title = escapeHtml(noteTitle(note));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0 auto; max-width: 760px; padding: 48px 24px; font-family: Georgia, "Times New Roman", serif; color: #1b1d20; line-height: 1.7; background: #fff; }
  h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 28px; }
  h2, h3 { line-height: 1.25; margin: 1.6em 0 0.5em; }
  p { margin: 0 0 1em; }
  blockquote { margin: 1em 0; padding-left: 1em; border-left: 3px solid #c9c4bb; color: #4a4f55; }
  pre { background: #f3f2ef; padding: 12px 14px; border-radius: 6px; overflow-x: auto; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.9em; }
  img { max-width: 100%; height: auto; }
  hr { border: 0; border-top: 1px solid #ddd; margin: 2em 0; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #ddd; padding: 6px 10px; text-align: left; }
  @media print { body { padding: 0; max-width: none; } }
</style>
</head>
<body>
<h1>${title}</h1>
<article>${note?.content || ''}</article>
</body>
</html>`;
}

export function downloadBlobFile(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  downloadBlobFile(filename, new Blob([content], { type: mime }));
}

export function printNote(note) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('tabindex', '-1');
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.srcdoc = buildNoteHtml(note);
  frame.onload = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } finally {
      window.setTimeout(() => frame.remove(), 1000);
    }
  };
  document.body.appendChild(frame);
}
