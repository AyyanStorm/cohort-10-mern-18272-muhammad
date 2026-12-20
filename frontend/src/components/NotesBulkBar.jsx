import { useEffect, useMemo, useRef, useState } from 'react';

import { ArchiveIcon, RestoreIcon, TrashIcon } from './Icons';
import { folderOptionList } from '../utils/folders';

export default function NotesBulkBar({
  selectedCount,
  loadedCount,
  allSelected,
  onToggleAll,
  onClear,
  folders = [],
  section = 'all',
  busy = false,
  onAction,
}) {
  const [folderId, setFolderId] = useState('');
  const selectAllRef = useRef(null);
  const options = useMemo(
    () => folderOptionList(folders, { includeAll: true }),
    [folders],
  );
  const isArchive = section === 'archive';
  const isTrash = section === 'trash';
  const canMove = !isArchive && !isTrash;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = selectedCount > 0 && !allSelected;
    }
  }, [selectedCount, allSelected]);

  return (
    <div className="notes-bulk-bar" role="region" aria-label="Bulk actions">
      <label className="notes-bulk-bar__select-all">
        <input
          ref={selectAllRef}
          type="checkbox"
          checked={Boolean(allSelected && loadedCount > 0)}
          onChange={onToggleAll}
          disabled={loadedCount === 0 || busy}
          aria-label="Select all loaded notes"
        />
        <span>Select all</span>
      </label>

      <span className="notes-bulk-bar__count" aria-live="polite">
        {selectedCount} selected
      </span>

      <div className="notes-bulk-bar__actions">
        {canMove && (
          <div className="notes-bulk-bar__move">
            <select
              className="notes-bulk-bar__select"
              aria-label="Move to folder"
              value={folderId}
              onChange={(event) => setFolderId(event.target.value)}
              disabled={busy || selectedCount === 0}
            >
              <option value="">Uncategorised</option>
              {options.map((option) => (
                <option key={option.id} value={String(option.id)}>
                  {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={busy || selectedCount === 0}
              onClick={() => onAction?.('move', folderId ? Number(folderId) : null)}
            >
              Move
            </button>
          </div>
        )}

        {canMove && (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={busy || selectedCount === 0}
            onClick={() => onAction?.('archive')}
          >
            <ArchiveIcon size={16} />
            Archive
          </button>
        )}

        {canMove && (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={busy || selectedCount === 0}
            onClick={() => onAction?.('trash')}
          >
            <TrashIcon size={16} />
            Move to trash
          </button>
        )}

        {isArchive && (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={busy || selectedCount === 0}
            onClick={() => onAction?.('unarchive')}
          >
            <RestoreIcon size={16} />
            Restore
          </button>
        )}

        {isTrash && (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={busy || selectedCount === 0}
            onClick={() => onAction?.('restore')}
          >
            <RestoreIcon size={16} />
            Restore
          </button>
        )}

        {selectedCount > 0 && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={busy}
            onClick={onClear}
          >
            Clear selection
          </button>
        )}
      </div>
    </div>
  );
}
