import { useCallback, useEffect, useState } from 'react';

import { listNotes } from '../api/notes.js';

const LIST_ERROR_MESSAGE = 'Could not load your notes';

function mergeById(previous, incoming) {
  const seen = new Set(previous.map((note) => note.id));
  return [...previous, ...incoming.filter((note) => !seen.has(note.id))];
}

export function useNotes(params = {}) {
  const [notes, setNotes] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [fuzzy, setFuzzy] = useState(false);

  const queryKey = JSON.stringify(params);

  const fetchPage = useCallback(
    async (targetPage, { append = false } = {}) => {
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const data = await listNotes({ ...JSON.parse(queryKey), page: targetPage });
        const received = data.notes ?? [];

        setNotes((current) => (append ? mergeById(current, received) : received));
        setPagination(data.pagination ?? null);
        setHasMore(Boolean(data.hasMore ?? data.pagination?.hasMore));
        setPage(targetPage);
        setFuzzy(Boolean(data.fuzzy));
        setError('');
      } catch {
        // Never surface the raw server/axios message: a bad search term or an
        // upstream failure should read as a plain retry hint, not as internals.
        setError(LIST_ERROR_MESSAGE);
        setFuzzy(false);
        // A failed first page leaves the list empty and stops further paging;
        // a failed extra page keeps whatever is already on screen.
        if (!append) {
          setNotes([]);
          setHasMore(false);
          setPage(1);
        }
      } finally {
        if (append) setLoadingMore(false);
        else setLoading(false);
      }
    },
    [queryKey],
  );

  useEffect(() => {
    // Changing search/sort/date filters re-runs this with page 1, which resets
    // both the list and the page counter.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchPage(1);
  }, [fetchPage]);

  const loadMore = useCallback(() => {
    if (loading || loadingMore || !hasMore) return Promise.resolve();
    return fetchPage(page + 1, { append: true });
  }, [fetchPage, hasMore, loading, loadingMore, page]);

  const reload = useCallback(() => fetchPage(1), [fetchPage]);

  return {
    notes,
    pagination,
    hasMore,
    page,
    loading,
    loadingMore,
    error,
    fuzzy,
    reload,
    loadMore,
    setNotes,
  };
}

export default useNotes;
