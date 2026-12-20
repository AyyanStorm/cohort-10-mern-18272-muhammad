// Lightweight typo-tolerant matching used only as a fallback when the exact
// ngram query returns nothing. Candidate notes are fetched in a bounded query
// and scored in memory, so a misspelled search never scans the whole table per
// request without a cap.

const WORD_PATTERN = /[\p{L}\p{N}]+/gu;

export function tokenizeWords(text) {
  if (typeof text !== 'string') return [];
  return text.toLowerCase().match(WORD_PATTERN) ?? [];
}

// Optimal string alignment (restricted Damerau-Levenshtein) distance; two
// characters swapping count as one edit, which is the most common typo.
export function damerauLevenshtein(a, b) {
  const left = [...String(a)];
  const right = [...String(b)];
  const rows = left.length + 1;
  const cols = right.length + 1;
  if (left.length === 0) return right.length;
  if (right.length === 0) return left.length;

  const matrix = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let i = 0; i < rows; i += 1) matrix[i][0] = i;
  for (let j = 0; j < cols; j += 1) matrix[0][j] = j;

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      let best = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
      if (
        i > 1 &&
        j > 1 &&
        left[i - 1] === right[j - 2] &&
        left[i - 2] === right[j - 1]
      ) {
        best = Math.min(best, matrix[i - 2][j - 2] + 1);
      }
      matrix[i][j] = best;
    }
  }
  return matrix[left.length][right.length];
}

export function fuzzyThreshold(token) {
  if (token.length < 4) return 0;
  if (token.length <= 5) return 1;
  if (token.length <= 8) return 1;
  return 2;
}

/**
 * Score one note against search tokens. Returns null when any token has no
 * word within its typo threshold; otherwise the total edit distance (lower is
 * a better match).
 */
export function scoreFuzzyNote(tokens, words) {
  if (tokens.length === 0 || words.length === 0) return null;
  let total = 0;
  for (const token of tokens) {
    const threshold = fuzzyThreshold(token);
    if (!threshold) continue;
    let best = Infinity;
    for (const word of words) {
      if (Math.abs(word.length - token.length) > threshold) continue;
      if (word[0] !== token[0] && threshold < 2) continue;
      const distance = damerauLevenshtein(token, word);
      if (distance < best) best = distance;
      if (best === 0) break;
    }
    if (best > threshold) return null;
    total += best;
  }
  return total;
}

export function fuzzySearchTokens(text) {
  return tokenizeWords(text).filter((token) => fuzzyThreshold(token) > 0);
}

export function stripHtml(text) {
  return String(text ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ');
}

export default {
  tokenizeWords,
  damerauLevenshtein,
  fuzzyThreshold,
  scoreFuzzyNote,
  fuzzySearchTokens,
  stripHtml,
};
