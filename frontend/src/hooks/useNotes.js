import { useCallback, useEffect, useState } from 'react';

import { listNotes } from '../api/notes.js';
import { getErrorMessage } from '../utils/errors.js';

export function useNotes(params = {}) {
  const [notes, setNotes] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const queryKey = JSON.stringify(params);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listNotes(JSON.parse(queryKey));
      setNotes(data.notes);
      setPagination(data.pagination);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load your notes'));
    } finally {
      setLoading(false);
    }
  }, [queryKey]);

  useEffect(() => {
    // Fetching on mount/param change is the intended effect behaviour here; the
    // synchronous setState is the loading flag this effect exists to drive.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return { notes, pagination, loading, error, reload: load, setNotes };
}

export default useNotes;
