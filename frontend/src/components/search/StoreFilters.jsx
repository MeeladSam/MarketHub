// src/components/search/StoreFilters.jsx
import { categories } from '../../data/categories.js';

const sortOptions = [
  { value: 'featured', label: 'Featured' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'newest', label: 'Newest' },
  { value: 'name', label: 'Name (A–Z)' },
];

export default function StoreFilters({ category, sort, onCategoryChange, onSortChange, resultCount }) {
  const chips = [{ id: 'all', name: 'All stores' }, ...categories];

  return (
    <div className="filters">
      <div className="filters__chips" role="tablist" aria-label="Store categories">
        {chips.map((c) => (
          <button
            key={c.id}
            role="tab"
            aria-selected={category === c.id}
            className={`chip ${category === c.id ? 'is-active' : ''}`}
            onClick={() => onCategoryChange(c.id)}
          >
            {c.name}
          </button>
        ))}
      </div>

      <div className="filters__bar">
        <span className="filters__count">
          {resultCount} {resultCount === 1 ? 'store' : 'stores'}
        </span>
        <label className="select">
          <span>Sort by</span>
          <select value={sort} onChange={(e) => onSortChange(e.target.value)}>
            {sortOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}