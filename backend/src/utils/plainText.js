import sanitizeHtml from 'sanitize-html';

// TipTap emits block-level HTML. Replacing the boundaries with a space before the
// tags are stripped stops words from adjacent blocks running together
// ("end of one" + "start of next" -> "one start" without it).
const BLOCK_BOUNDARY =
  /<\/(?:p|div|li|ul|ol|h[1-6]|blockquote|pre|table|thead|tbody|tr|td|th|section|article|figure|figcaption)>|<br\s*\/?>/gi;

const ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
};

/**
 * Convert TipTap/HTML content into searchable plain text.
 * Tags are dropped, entities decoded, and all whitespace collapsed to single spaces.
 *
 * @param {string} html
 * @returns {string}
 */
export function toPlainText(html) {
  if (typeof html !== 'string') return '';

  const withBoundaries = html.replace(BLOCK_BOUNDARY, ' ');
  const text = sanitizeHtml(withBoundaries, {
    allowedTags: [],
    allowedAttributes: {},
    // Keep the words themselves even when they sit in a tag we stripped.
    disallowedTagsMode: 'discard',
  });

  // sanitize-html re-encodes text nodes, which leaves `&amp;` style artefacts in
  // what should be plain prose. Decode the handful of entities that appear in
  // real TipTap output so downstream prompts and search get readable text.
  const decoded = text.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (match) => ENTITIES[match] ?? match);

  return decoded.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

export default toPlainText;
