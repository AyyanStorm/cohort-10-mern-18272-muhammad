// Server-side search operators. Operators are removed from the free-text part
// before it reaches the ngram BOOLEAN MODE query; each operator becomes a
// structured, ownership-scoped predicate in noteRepository.applyFilters.

const OPERATOR_PATTERN = /(^|\s)(tag|folder|category|is|created|updated):(?:"([^"]*)"|(\S+))/gi;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const COMPARATORS = ['>=', '<=', '>', '<'];

function isValidDate(value) {
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return false;
  return date.toISOString().slice(0, 10) === value;
}

function startOfDay(date) {
  return `${date} 00:00:00`;
}

function endOfDay(date) {
  return `${date} 23:59:59.999`;
}

/**
 * Convert a date operator value into inclusive/exclusive SQL bounds.
 * Supports exact dates (same day), ranges (a..b), and >=, >, <=, < prefixes.
 */
export function parseDateOperator(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return null;

  if (value.includes('..')) {
    const [fromRaw, toRaw] = value.split('..');
    if (!isValidDate(fromRaw) || !isValidDate(toRaw)) return null;
    return {
      fromValue: startOfDay(fromRaw),
      fromInclusive: true,
      toValue: endOfDay(toRaw),
      toInclusive: true,
    };
  }

  for (const comparator of COMPARATORS) {
    if (value.startsWith(comparator)) {
      const date = value.slice(comparator.length);
      if (!isValidDate(date)) return null;
      if (comparator === '>=') {
        return { fromValue: startOfDay(date), fromInclusive: true };
      }
      if (comparator === '>') {
        return { fromValue: endOfDay(date), fromInclusive: false };
      }
      if (comparator === '<=') {
        return { toValue: endOfDay(date), toInclusive: true };
      }
      return { toValue: startOfDay(date), toInclusive: false };
    }
  }

  if (!isValidDate(value)) return null;
  return {
    fromValue: startOfDay(value),
    fromInclusive: true,
    toValue: endOfDay(value),
    toInclusive: true,
  };
}

// Explicit API params (updatedFrom / updatedTo) use the same date semantics.
export function parseDateParam(value, { endOfDay: asEnd = false } = {}) {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (DATE_PATTERN.test(raw) && isValidDate(raw)) {
    return asEnd ? endOfDay(raw) : startOfDay(raw);
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : date;
}

const TRUE_FLAGS = {
  pinned: 'pinned',
  favorite: 'favorite',
  favourite: 'favorite',
  locked: 'locked',
  archived: 'archived',
  trash: 'trashed',
  trashed: 'trashed',
  deleted: 'trashed',
};

function emptyOperators() {
  return {
    tags: [],
    folders: [],
    flags: {},
    created: null,
    updated: null,
  };
}

/**
 * Split a raw search string into free text plus structured operators.
 * Unrecognised or malformed operator tokens stay in the free-text query.
 */
export function parseSearchQuery(raw) {
  if (typeof raw !== 'string') {
    return { text: '', ...emptyOperators() };
  }

  const operators = emptyOperators();
  const text = raw.replace(OPERATOR_PATTERN, (match, prefix, key, quoted, bare) => {
    const lowerKey = key.toLowerCase();
    const value = String(quoted ?? bare ?? '').trim();

    if (lowerKey === 'tag' && value) {
      if (!operators.tags.some((tag) => tag.toLowerCase() === value.toLowerCase())) {
        operators.tags.push(value);
      }
      return prefix;
    }
    if ((lowerKey === 'folder' || lowerKey === 'category') && value) {
      if (!operators.folders.some((folder) => folder.toLowerCase() === value.toLowerCase())) {
        operators.folders.push(value);
      }
      return prefix;
    }
    if (lowerKey === 'is' && TRUE_FLAGS[value.toLowerCase()]) {
      operators.flags[TRUE_FLAGS[value.toLowerCase()]] = true;
      return prefix;
    }
    if (lowerKey === 'created' || lowerKey === 'updated') {
      const range = parseDateOperator(value);
      if (range) {
        operators[lowerKey] = range;
        return prefix;
      }
    }
    return match;
  });

  return {
    text: text.replace(/\s+/g, ' ').trim(),
    ...operators,
  };
}

export function hasStructuredOperators(parsed) {
  return Boolean(
    parsed &&
      (parsed.tags.length > 0 ||
        parsed.folders.length > 0 ||
        Object.keys(parsed.flags).length > 0 ||
        parsed.created ||
        parsed.updated),
  );
}

export default { parseSearchQuery, parseDateOperator, parseDateParam, hasStructuredOperators };
