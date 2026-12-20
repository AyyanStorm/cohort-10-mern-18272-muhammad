const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'div',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'mark',
  'h1',
  'h2',
  'h3',
  'ul',
  'ol',
  'li',
  'blockquote',
  'hr',
  'code',
  'pre',
  'span',
  'img',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'details',
  'summary',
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

const CALLOUT_KINDS = new Set(['info', 'warning', 'success', 'danger']);

const CODE_LANGUAGES = new Set([
  'plaintext',
  'javascript',
  'typescript',
  'python',
  'bash',
  'json',
  'sql',
  'html',
  'css',
  'markdown',
]);

const SAFE_COLOR = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*(0|1|0?\.\d+))?\s*\))$/;

function safeStyleValue(value) {
  return SAFE_COLOR.test(String(value || '').trim());
}

function stripAttributes(node) {
  Array.from(node.attributes).forEach((attr) => node.removeAttribute(attr.name));
}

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
      stripAttributes(node);
      node.setAttribute('src', src);
      node.setAttribute('alt', alt);
      node.setAttribute('loading', 'lazy');
      return;
    }

    if (tag === 'ul' && node.getAttribute('data-type') === 'taskList') {
      stripAttributes(node);
      node.setAttribute('data-type', 'taskList');
      return;
    }

    if (tag === 'li' && node.getAttribute('data-type') === 'taskItem') {
      const checked = node.getAttribute('data-checked') === 'true';
      stripAttributes(node);
      node.setAttribute('data-type', 'taskItem');
      node.setAttribute('data-checked', checked ? 'true' : 'false');
      return;
    }

    if (tag === 'span') {
      const style = node.getAttribute('style') || '';
      const colorMatch = /(?:^|;)\s*color:\s*([^;]+)/i.exec(style);
      const backgroundColorMatch = /(?:^|;)\s*background-color:\s*([^;]+)/i.exec(style);
      const latex = node.getAttribute('data-latex');
      const isEquation = node.hasAttribute('data-equation');
      const hljsClass = (node.getAttribute('class') || '')
        .split(/\s+/)
        .find((name) => /^hljs-[a-z-]+$/.test(name));
      stripAttributes(node);
      if (isEquation) {
        node.setAttribute('data-equation', '');
        node.setAttribute('data-latex', latex ?? node.textContent ?? '');
        node.setAttribute('class', 'equation-node');
      } else {
        if (hljsClass) node.setAttribute('class', hljsClass);
        if (colorMatch && safeStyleValue(colorMatch[1])) node.style.color = colorMatch[1].trim();
        if (backgroundColorMatch && safeStyleValue(backgroundColorMatch[1])) {
          node.style.backgroundColor = backgroundColorMatch[1].trim();
        }
      }
      return;
    }

    if (tag === 'mark') {
      const color = node.getAttribute('data-color') || '';
      const style = node.getAttribute('style') || '';
      const background = /(?:^|;)\s*background-color:\s*([^;]+)/i.exec(style)?.[1];
      stripAttributes(node);
      if (safeStyleValue(color)) {
        node.setAttribute('data-color', color.trim());
        node.style.backgroundColor = color.trim();
      } else if (background && safeStyleValue(background)) {
        node.setAttribute('data-color', background.trim());
        node.style.backgroundColor = background.trim();
      }
      return;
    }

    if (tag === 'div') {
      const callout = node.getAttribute('data-callout');
      const className = node.getAttribute('class') || '';
      stripAttributes(node);
      if (callout && CALLOUT_KINDS.has(callout)) {
        node.setAttribute('data-callout', callout);
        node.setAttribute('class', `callout callout--${callout}`);
      } else if (className.split(/\s+/).includes('collapsible__content')) {
        node.setAttribute('class', 'collapsible__content');
      }
      return;
    }

    if (tag === 'details') {
      const isCollapsible = node.hasAttribute('data-collapsible');
      const isOpen = node.hasAttribute('open');
      stripAttributes(node);
      if (isCollapsible) {
        node.setAttribute('data-collapsible', '');
        node.setAttribute('class', 'collapsible');
        if (isOpen) node.setAttribute('open', 'open');
      }
      return;
    }

    if (tag === 'summary') {
      stripAttributes(node);
      node.setAttribute('class', 'collapsible__summary');
      return;
    }

    if (tag === 'th' || tag === 'td') {
      const colspan = node.getAttribute('colspan');
      const rowspan = node.getAttribute('rowspan');
      stripAttributes(node);
      if (/^\d{1,2}$/.test(colspan || '')) node.setAttribute('colspan', colspan);
      if (/^\d{1,2}$/.test(rowspan || '')) node.setAttribute('rowspan', rowspan);
      return;
    }

    if (tag === 'code' || tag === 'pre') {
      const className = node.getAttribute('class') || '';
      const language = className
        .split(/\s+/)
        .find((name) => name.startsWith('language-'))
        ?.replace('language-', '');
      stripAttributes(node);
      if (language && CODE_LANGUAGES.has(language)) {
        node.setAttribute('class', `language-${language}`);
      }
      return;
    }

    stripAttributes(node);
  };

  Array.from(root.childNodes).forEach(cleanNode);
  return root.innerHTML;
}

export default sanitizePreviewHtml;
