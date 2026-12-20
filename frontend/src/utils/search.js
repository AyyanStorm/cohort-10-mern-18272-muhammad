// Client-side helpers that mirror the backend search operator parser. They are
// only used to strip operators from highlight text and to build saved-search
// snapshots; the server remains the source of truth for filtering.
const OPERATOR_PATTERN = /(^|\s)(tag|folder|category|is|created|updated):(?:"[^"]*"|\S+)/gi;

export const SORT_VALUES = [
  'updated',
  'newest',
  'oldest',
  'title',
  'title_desc',
  'size_desc',
  'size_asc',
  'custom',
];

export const OPERATOR_HINTS = [
  { value: 'tag:', label: 'tag:', description: 'Has a tag' },
  { value: 'folder:', label: 'folder:', description: 'In a folder' },
  { value: 'is:pinned', label: 'is:pinned', description: 'Pinned notes' },
  { value: 'is:favorite', label: 'is:favorite', description: 'Favorite notes' },
  { value: 'is:locked', label: 'is:locked', description: 'Locked notes' },
  { value: 'is:archived', label: 'is:archived', description: 'Archived notes' },
  { value: 'created:', label: 'created:', description: 'Created on / range' },
  { value: 'updated:', label: 'updated:', description: 'Updated on / range' },
];

export function stripSearchOperators(raw) {
  return String(raw ?? '')
    .replace(OPERATOR_PATTERN, '$1')
    .replace(/"/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildFilterSnapshot(filters, section) {
  const status = section === 'pinned' || section === 'favorites' ? section : 'all';
  const snapshot = {
    status,
    sort: SORT_VALUES.includes(filters.sort) ? filters.sort : 'updated',
    categoryId: filters.categoryId ?? null,
    tagId: filters.tagId ?? null,
    tagIds: Array.isArray(filters.tagIds) ? [...filters.tagIds] : [],
    tagMatch: filters.tagMatch === 'all' ? 'all' : 'any',
    from: filters.from ?? '',
    to: filters.to ?? '',
    updatedFrom: filters.updatedFrom ?? '',
    updatedTo: filters.updatedTo ?? '',
  };
  if (!snapshot.tagIds.length) snapshot.tagMatch = 'any';
  if (snapshot.tagIds.length === 1) {
    snapshot.tagId = snapshot.tagIds[0];
    snapshot.tagIds = [];
    snapshot.tagMatch = 'any';
  } else if (snapshot.tagIds.length > 1) {
    snapshot.tagId = null;
  }
  return snapshot;
}

export function hasActiveSearch(snapshot, query = '') {
  return Boolean(
    String(query ?? '').trim() ||
      (snapshot.status && snapshot.status !== 'all') ||
      snapshot.categoryId ||
      snapshot.tagId ||
      snapshot.tagIds?.length ||
      snapshot.from ||
      snapshot.to ||
      snapshot.updatedFrom ||
      snapshot.updatedTo,
  );
}

export function savedSearchMeta(saved) {
  const filters = saved?.filters ?? {};
  const parts = [];
  if (filters.status === 'pinned') parts.push('Pinned');
  if (filters.status === 'favorites') parts.push('Favorites');
  if (filters.categoryId) parts.push('Category');
  if (filters.tagIds?.length) parts.push(`${filters.tagIds.length} tags`);
  else if (filters.tagId) parts.push('Tag');
  if (filters.from || filters.to) parts.push('Created date');
  if (filters.updatedFrom || filters.updatedTo) parts.push('Edited date');
  if (saved?.query) parts.unshift(saved.query);
  return parts.join(' · ');
}
