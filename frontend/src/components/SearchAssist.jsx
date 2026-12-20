import { useEffect, useState } from 'react';

import { getSearchSuggestions } from '../api/searches.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { CloseIcon, ClockIcon, FolderIcon, FileTextIcon, TagIcon, BookmarkIcon } from './Icons.jsx';
import { OPERATOR_HINTS } from '../utils/search.js';

const TYPE_ICON = {
  history: ClockIcon,
  saved: BookmarkIcon,
  tag: TagIcon,
  folder: FolderIcon,
  note: FileTextIcon,
};

export default function SearchAssist({
  open,
  query,
  reloadKey = 0,
  onPick,
  onClearHistory,
}) {
  const debouncedQuery = useDebounce(query, 180);
  const [items, setItems] = useState([]);
  const [loadedKey, setLoadedKey] = useState('');

  const requestKey = `${open ? 'open' : 'closed'}:${debouncedQuery}:${reloadKey}`;

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    getSearchSuggestions(debouncedQuery)
      .then((suggestions) => {
        if (!active) return;
        setItems(suggestions);
        setLoadedKey(requestKey);
      })
      .catch(() => {
        if (!active) return;
        setItems([]);
        setLoadedKey(requestKey);
      });
    return () => {
      active = false;
    };
  }, [open, debouncedQuery, reloadKey, requestKey]);

  if (!open) return null;

  const visibleItems = loadedKey === requestKey ? items : [];
  const hasHistory = visibleItems.some((item) => item.type === 'history');

  return (
    <div className="search-assist" id="search-assist" role="listbox" aria-label="Search suggestions">
      {visibleItems.length > 0 ? (
        <div className="search-assist__list">
          {visibleItems.map((item, index) => {
            const Icon = TYPE_ICON[item.type] ?? FileTextIcon;
            return (
              <button
                key={`${item.type}-${item.savedId ?? item.value}-${index}`}
                type="button"
                role="option"
                aria-selected="false"
                className="search-assist__item"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPick(item)}
              >
                <span className="search-assist__icon" aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span className="search-assist__text">
                  <span className="search-assist__label">{item.label}</span>
                  <span className="search-assist__sub">{item.subtitle}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="search-assist__empty">
          {query.trim()
            ? 'No suggestions — try an operator below.'
            : 'Search by keyword or use an operator below.'}
        </div>
      )}

      <div className="search-assist__foot">
        <span className="search-assist__foot-label">Operators</span>
        <div className="search-assist__hints">
          {OPERATOR_HINTS.map((hint) => (
            <button
              key={hint.value}
              type="button"
              className="search-assist__hint"
              title={hint.description}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick({ type: 'operator', value: hint.value, label: hint.label })}
            >
              {hint.label}
            </button>
          ))}
        </div>
        {hasHistory && onClearHistory && (
          <button
            type="button"
            className="search-assist__clear"
            onMouseDown={(event) => event.preventDefault()}
            onClick={onClearHistory}
          >
            <CloseIcon size={13} />
            Clear history
          </button>
        )}
      </div>
    </div>
  );
}
