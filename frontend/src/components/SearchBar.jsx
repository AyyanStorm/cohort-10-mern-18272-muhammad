import { useState } from 'react';

export default function SearchBar({
  search,
  onSearchChange,
  sort,
  onSortChange,
  from,
  onFromChange,
  to,
  onToChange,
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeFilters = [sort !== 'newest', Boolean(from), Boolean(to)].filter(Boolean).length;
  const hasFilters = Boolean(search) || activeFilters > 0;

  function clearFilters() {
    onSearchChange('');
    onSortChange('newest');
    onFromChange('');
    onToChange('');
  }

  return (
    <div className="search-bar">
      <div className="search-bar__search">
        <label htmlFor="notes-search">Search notes</label>
        <input
          id="notes-search"
          type="search"
          value={search}
          placeholder="Search titles and content…"
          onChange={(event) => onSearchChange(event.target.value)}
        />
      </div>

      <button
        type="button"
        className="ghost search-bar__toggle"
        onClick={() => setFiltersOpen((open) => !open)}
        aria-expanded={filtersOpen}
        aria-controls="notes-filters"
      >
        Filters
        {activeFilters > 0 && <span className="search-bar__count">{activeFilters}</span>}
      </button>

      <div
        id="notes-filters"
        className="search-bar__filters"
        data-open={filtersOpen ? 'true' : 'false'}
      >
        <div>
          <label htmlFor="notes-sort">Sort</label>
          <select
            id="notes-sort"
            value={sort}
            onChange={(event) => onSortChange(event.target.value)}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="updated">Recently updated</option>
            <option value="title">Title A–Z</option>
          </select>
        </div>

        <div>
          <label htmlFor="notes-from">From</label>
          <input
            id="notes-from"
            type="date"
            value={from}
            onChange={(event) => onFromChange(event.target.value)}
          />
        </div>

        <div>
          <label htmlFor="notes-to">To</label>
          <input
            id="notes-to"
            type="date"
            value={to}
            onChange={(event) => onToChange(event.target.value)}
          />
        </div>
      </div>

      {hasFilters && (
        <button type="button" className="ghost search-bar__clear" onClick={clearFilters}>
          Clear search and filters
        </button>
      )}
    </div>
  );
}
