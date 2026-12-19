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
];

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
