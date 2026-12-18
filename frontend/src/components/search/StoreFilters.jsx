// src/components/search/StoreFilters.jsx

const sortOptions = [
  { value: 'featured', label: 'Featured' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'newest', label: 'Newest' },
  { value: 'name', label: 'Name (A-Z)' },
];

export default function StoreFilters({
  sort,
  onSortChange,
  resultCount,
}) {
  return (
    <div className="filters">
      <div className="filters__bar">
        <span className="filters__count">
          {resultCount} {resultCount === 1 ? 'store' : 'stores'}
        </span>

        <label className="select">
          <span>Sort by</span>
          <select
            value={sort}
            onChange={(e) => onSortChange(e.target.value)}
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
