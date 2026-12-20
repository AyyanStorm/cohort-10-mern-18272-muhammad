import sanitizeHtml from 'sanitize-html';

const ALLOWED_TAGS = [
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
  'a',
  'code',
  'pre',
  'span',
  'img',
  'label',
  'input',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'colgroup',
  'col',
  'details',
  'summary',
];

const CALLOUT_KINDS = ['info', 'warning', 'success', 'danger'];
const CODE_LANGUAGES = [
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
];

const SAFE_COLOR = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*(0|1|0?\.\d+))?\s*\))$/;

export function sanitizeNoteContent(content) {
  if (typeof content !== 'string') return '';
  return sanitizeHtml(content, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt'],
      ul: ['data-type'],
      li: ['data-type', 'data-checked'],
      input: ['type', 'checked', 'disabled'],
      span: ['class', 'style', 'data-equation', 'data-latex'],
      mark: ['style', 'data-color'],
      div: ['class', 'data-callout'],
      details: ['class', 'data-collapsible', 'open'],
      summary: ['class'],
      th: ['colspan', 'rowspan', 'colwidth'],
      td: ['colspan', 'rowspan', 'colwidth'],
      col: ['style', 'span', 'width'],
      colgroup: ['style'],
      pre: ['class'],
      code: ['class'],
    },
    allowedClasses: {
      span: ['equation-node', 'hljs-*'],
      div: ['callout', ...CALLOUT_KINDS.map((kind) => `callout--${kind}`), 'collapsible__content'],
      details: ['collapsible'],
      summary: ['collapsible__summary'],
      pre: CODE_LANGUAGES.map((language) => `language-${language}`),
      code: CODE_LANGUAGES.map((language) => `language-${language}`),
    },
    allowedStyles: {
      '*': {
        color: [SAFE_COLOR],
        'background-color': [SAFE_COLOR],
        width: [/^\d{1,4}(px|%)$/],
        'text-align': [/^(left|center|right)$/],
      },
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    // Only images served by our own attachment endpoint may be embedded; this
    // keeps out tracking pixels and external hotlinks.
    exclusiveFilter: (frame) =>
      frame.tag === 'img' && !/^\/api\/attachments\/\d+$/.test(frame.attribs.src || ''),
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer', target: '_blank' }),
    },
  });
}

/**
 * Titles are stored as plain text and rendered as text by React, so only
 * whitespace normalisation is needed here.
 */
export function sanitizeTitle(title) {
  return String(title ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tag names are plain text; markup is stripped, whitespace collapsed, and a
 * leading "#" dropped so "#work" and "work" are the same tag.
 */
export function sanitizeTagName(name) {
  return sanitizeHtml(String(name ?? ''), { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^#+/, '')
    .trim();
}
