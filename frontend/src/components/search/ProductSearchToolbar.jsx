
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

  // Debounced live search.
  useEffect(() => {
    if (value.trim() === query.trim()) {
      return undefined;
    }

    const timeout = setTimeout(() => {
      onQueryChange(value);
    }, 250);

    return () => clearTimeout(timeout);
  }, [value, query, onQueryChange]);

  const handleSubmit = (event) => {
    event.preventDefault();
    onQueryChange(value);
  };

  return (
    <form className="sf-toolbar" role="search" onSubmit={handleSubmit}>
      <div className="sf-toolbar__search">
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          aria-hidden="true"
        >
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
          onChange={(event) => setValue(event.target.value)}
        />
      </div>

      <button
        type="button"
        className="sf-toolbar__filters-btn"
        aria-expanded={filtersOpen}
        aria-controls="store-filters"
        onClick={onToggleFilters}
      >
        Filters

        {filterCount > 0 && (
          <span className="sf-toolbar__badge">{filterCount}</span>
        )}
      </button>

      <label className="sf-toolbar__sort">
        <span>Sort by</span>

        <select
          value={sort}
          onChange={(event) => onSortChange(event.target.value)}
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </form>
  );
}
