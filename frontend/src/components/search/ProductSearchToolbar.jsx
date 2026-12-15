// src/components/search/ProductSearchToolbar.jsx
import { useEffect, useState } from 'react';
import { SORT_OPTIONS } from '../../services/search/searchRequest.js';

export default function ProductSearchToolbar({
  storeName,
  query,
  onQueryChange,
  sort,
  onSortChange,
  filterCount,
  filtersOpen,
  onToggleFilters,
}) {
  const [value, setValue] = useState(query);

  // Keep the input in sync when the URL changes (Clear all, back button, shared link).
  useEffect(() => {
    setValue((current) => (current.trim() === query.trim() ? current : query));
  }, [query]);

  // Debounced live search (250 ms).
  useEffect(() => {
    if (value.trim() === query.trim()) return undefined;
    const timeout = setTimeout(() => onQueryChange(value), 250);
    return () => clearTimeout(timeout);
  }, [value, query, onQueryChange]);

  return (
    <form
      className="sf-toolbar"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onQueryChange(value);
      }}
    >
      <div className="sf-toolbar__search">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            d="M10.5 3a7.5 7.5 0 105.3 12.8l4.2 4.2 1.4-1.4-4.2-4.2A7.5 7.5 0 0010.5 3zm0 2a5.5 5.5 0 110 11 5.5 5.5 0 010-11z"
            fill="currentColor"
          />
        </svg>
        <input
          type="search"
          value={value}
          placeholder={`Search ${storeName}…`}
          aria-label={`Search products in ${storeName}`}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>

      <button
        type="button"
        className="sf-toolbar__filters-btn"
        aria-expanded={filtersOpen}
        aria-controls="store-filters"
        onClick={onToggleFilters}
      >
        Filters{filterCount > 0 && <span className="sf-toolbar__badge">{filterCount}</span>}
      </button>

      <label className="sf-toolbar__sort">
        <span>Sort by</span>
        <select value={sort} onChange={(e) => onSortChange(e.target.value)}>
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    </form>
  );
}