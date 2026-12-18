const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'h1',
  'h2',
  'h3',
  'ul',
  'ol',
  'li',
  'blockquote',
  'code',
  'pre',
  'span',
  'img',
]);

const DANGEROUS_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'template',
  'form',
  'input',
  'button',
]);

/**
 * Defence-in-depth sanitizer for rendering a note's stored HTML in the
 * preview popup. The backend already sanitizes saved content, but the preview
 * renders HTML directly, so only simple formatting tags and our own attachment
 * images are allowed here too. Links are flattened to styled spans because the
 * whole preview is itself a link that opens the note.
 */
export function sanitizePreviewHtml(html) {
  if (typeof html !== 'string' || !html.trim()) return '';
  const parsed = new DOMParser().parseFromString(`<div id="note-preview-root">${html}</div>`, 'text/html');
  const root = parsed.getElementById('note-preview-root');
  if (!root) return '';

  const cleanNode = (node) => {
    if (node.nodeType === 3) return; // text
    if (node.nodeType !== 1) {
      node.remove();
      return;
    }
    const tag = node.tagName.toLowerCase();
    if (DANGEROUS_TAGS.has(tag)) {
      node.remove();
      return;
    }

    Array.from(node.childNodes).forEach(cleanNode);

    if (tag === 'a') {
      const span = parsed.createElement('span');
      span.className = 'note-preview__link';
      while (node.firstChild) span.appendChild(node.firstChild);
      node.replaceWith(span);
      return;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      const parent = node.parentNode;
      if (!parent) {
        node.remove();
        return;
      }
      while (node.firstChild) parent.insertBefore(node.firstChild, node);
      node.remove();
      return;
    }

    if (tag === 'img') {
      const src = node.getAttribute('src') || '';
      if (!/^\/api\/attachments\/\d+$/.test(src)) {
        node.remove();
        return;
      }
      const alt = node.getAttribute('alt') || '';
      Array.from(node.attributes).forEach((attr) => node.removeAttribute(attr.name));
      node.setAttribute('src', src);
      node.setAttribute('alt', alt);
      node.setAttribute('loading', 'lazy');
      return;
    }

    if (tag === 'ul' && node.getAttribute('data-type') === 'taskList') {
      Array.from(node.attributes).forEach((attr) => node.removeAttribute(attr.name));
      node.setAttribute('data-type', 'taskList');
      return;
    }

    if (tag === 'li' && node.getAttribute('data-type') === 'taskItem') {
      const checked = node.getAttribute('data-checked') === 'true';
      Array.from(node.attributes).forEach((attr) => node.removeAttribute(attr.name));
      node.setAttribute('data-type', 'taskItem');
      node.setAttribute('data-checked', checked ? 'true' : 'false');
      return;
    }

    Array.from(node.attributes).forEach((attr) => node.removeAttribute(attr.name));
  };

  Array.from(root.childNodes).forEach(cleanNode);
  return root.innerHTML;
}

export default sanitizePreviewHtml;
