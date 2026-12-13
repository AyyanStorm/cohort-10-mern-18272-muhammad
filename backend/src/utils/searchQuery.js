// MySQL BOOLEAN MODE treats these characters as operators, so a raw user term
// like `c++ (draft)` or `-weekend` would either throw or silently change the
// meaning of the query. They are stripped before the query string is built.
const BOOLEAN_OPERATORS = /[+\-@()<>~*"]/g;

// The ngram parser indexes 2-character sequences (ngram_token_size = 2), so a
// 1-character word can never match. Dropping those also keeps a multi-word AND
// query from becoming unsatisfiable.
const MIN_TOKEN_LENGTH = 2;

/**
 * Reduce a user-typed term to the words that are safe to search on.
 * @param {string} term
 * @returns {string} whitespace-separated words, no boolean operators
 */
export function sanitizeSearchTerm(term) {
  if (typeof term !== 'string') return '';

  return term
    .replace(BOOLEAN_OPERATORS, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Build the BOOLEAN MODE query for the ngram index: every remaining word gets a
 * trailing `*` (prefix wildcard) and a leading `+`, so a multi-word search must
 * match all of the words rather than any one of them.
 * @param {string} term
 * @returns {string} query string, or '' when nothing searchable is left
 */
export function buildBooleanSearch(term) {
  const cleaned = sanitizeSearchTerm(term);
  if (!cleaned) return '';

  return cleaned
    .split(' ')
    .filter((token) => token.length >= MIN_TOKEN_LENGTH)
    .map((token) => `+${token}*`)
    .join(' ');
}

export default { sanitizeSearchTerm, buildBooleanSearch };
