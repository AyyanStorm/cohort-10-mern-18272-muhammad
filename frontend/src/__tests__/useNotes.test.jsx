import { act, renderHook, waitFor } from '@testing-library/react';

import { listNotes } from '../api/notes.js';
import { useNotes } from '../hooks/useNotes.js';

jest.mock('../api/notes.js', () => ({
  listNotes: jest.fn(),
}));

const note = (id) => ({ id, title: `Note ${id}`, content: '<p>body</p>' });

function page(items, { page: pageNumber = 1, hasMore = false, total = items.length } = {}) {
  return {
    notes: items,
    total,
    hasMore,
    pagination: { page: pageNumber, limit: 20, total, pages: 2, hasMore },
  };
}

describe('useNotes pagination', () => {
  beforeEach(() => {
    listNotes.mockReset();
  });

  it('loads the first page on mount', async () => {
    listNotes.mockResolvedValue(page([note(1), note(2)], { hasMore: true, total: 3 }));

    const { result } = renderHook(() => useNotes({ sort: 'newest' }));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(listNotes).toHaveBeenCalledWith({ sort: 'newest', page: 1 });
    expect(result.current.notes).toHaveLength(2);
    expect(result.current.hasMore).toBe(true);
  });

  it('requests the next page and appends its notes', async () => {
    listNotes
      .mockResolvedValueOnce(page([note(1), note(2)], { hasMore: true, total: 3 }))
      .mockResolvedValueOnce(page([note(3)], { page: 2, hasMore: false, total: 3 }));

    const { result } = renderHook(() => useNotes({}));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.loadMore();
    });

    expect(listNotes).toHaveBeenLastCalledWith({ page: 2 });
    expect(result.current.notes.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(result.current.page).toBe(2);
    expect(result.current.hasMore).toBe(false);
  });

  it('drops duplicates when a note already sits in the list', async () => {
    listNotes
      .mockResolvedValueOnce(page([note(1)], { hasMore: true, total: 2 }))
      .mockResolvedValueOnce(page([note(1), note(2)], { page: 2, hasMore: false, total: 2 }));

    const { result } = renderHook(() => useNotes({}));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.loadMore();
    });

    expect(result.current.notes.map((item) => item.id)).toEqual([1, 2]);
  });

  it('does not fetch another page when there are none left', async () => {
    listNotes.mockResolvedValue(page([note(1)], { hasMore: false, total: 1 }));

    const { result } = renderHook(() => useNotes({}));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.loadMore();
    });

    expect(listNotes).toHaveBeenCalledTimes(1);
  });

  it('resets to page 1 and replaces the list when the query changes', async () => {
    listNotes
      .mockResolvedValueOnce(page([note(1), note(2)], { hasMore: true, total: 3 }))
      .mockResolvedValueOnce(page([note(3)], { page: 2, hasMore: false, total: 3 }))
      .mockResolvedValueOnce(page([note(9)], { hasMore: false, total: 1 }));

    const { result, rerender } = renderHook(({ params }) => useNotes(params), {
      initialProps: { params: { sort: 'newest' } },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.page).toBe(2);

    rerender({ params: { sort: 'newest', search: 'alpha' } });

    await waitFor(() => expect(result.current.page).toBe(1));
    expect(listNotes).toHaveBeenLastCalledWith({ sort: 'newest', search: 'alpha', page: 1 });
    expect(result.current.notes.map((item) => item.id)).toEqual([9]);
    expect(result.current.hasMore).toBe(false);
  });

  it('hides raw server errors behind a plain message', async () => {
    listNotes.mockRejectedValue(new Error('ER_PARSE_ERROR: select failed at +++'));

    const { result } = renderHook(() => useNotes({ search: '+++' }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe('Could not load your notes');
    expect(result.current.error).not.toContain('ER_PARSE_ERROR');
  });
});
