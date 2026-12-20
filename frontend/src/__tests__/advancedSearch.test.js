import {
  buildFilterSnapshot,
  hasActiveSearch,
  OPERATOR_HINTS,
  savedSearchMeta,
  stripSearchOperators,
} from '../utils/search.js';

describe('advanced search helpers', () => {
  it('strips operators and quotes before highlighting free text', () => {
    expect(stripSearchOperators('quarterly tag:"Client Work" folder:Notes is:pinned')).toBe(
      'quarterly',
    );
    expect(stripSearchOperators('"meeting notes" created:>=2026-12-01')).toBe('meeting notes');
    expect(stripSearchOperators('tag:work')).toBe('');
    expect(stripSearchOperators(null)).toBe('');
  });

  it('builds a compact, serialisable filter snapshot', () => {
    const snapshot = buildFilterSnapshot(
      {
        sort: 'title',
        categoryId: 5,
        tagId: null,
        tagIds: [2, 3],
        tagMatch: 'all',
        from: '2026-01-01',
        to: '',
        updatedFrom: '2026-12-01',
        updatedTo: '',
      },
      'favorites',
    );

    expect(snapshot).toEqual({
      status: 'favorites',
      sort: 'title',
      categoryId: 5,
      tagId: null,
      tagIds: [2, 3],
      tagMatch: 'all',
      from: '2026-01-01',
      to: '',
      updatedFrom: '2026-12-01',
      updatedTo: '',
    });
  });

  it('keeps a single sidebar tag as tagId and normalises one selected filter tag', () => {
    const snapshot = buildFilterSnapshot({ sort: 'unknown', tagId: 7 }, 'all');
    expect(snapshot.sort).toBe('updated');
    expect(snapshot.tagId).toBe(7);
    expect(snapshot.tagIds).toEqual([]);
    expect(snapshot.tagMatch).toBe('any');
    expect(snapshot.status).toBe('all');

    const single = buildFilterSnapshot({ tagIds: [9], tagMatch: 'all' }, 'all');
    expect(single.tagId).toBe(9);
    expect(single.tagIds).toEqual([]);
    expect(single.tagMatch).toBe('any');
  });

  it('detects whether a search or filter is worth saving', () => {
    const empty = buildFilterSnapshot({}, 'all');
    expect(hasActiveSearch(empty, '')).toBe(false);
    expect(hasActiveSearch(empty, 'roadmap')).toBe(true);
    expect(hasActiveSearch({ ...empty, status: 'pinned' }, '')).toBe(true);
    expect(hasActiveSearch({ ...empty, updatedFrom: '2026-12-01' }, '')).toBe(true);
  });

  it('summarises saved searches and exposes operator hints', () => {
    expect(
      savedSearchMeta({
        name: 'Work',
        query: 'quarterly',
        filters: { status: 'pinned', tagIds: [1, 2], updatedFrom: '2026-12-01' },
      }),
    ).toBe('quarterly · Pinned · 2 tags · Edited date');
    expect(OPERATOR_HINTS.map((hint) => hint.label)).toEqual(
      expect.arrayContaining(['tag:', 'folder:', 'is:pinned', 'created:', 'updated:']),
    );
  });
});
