// src/components/search/ActiveFilters.jsx
export default function ActiveFilters({ items, onRemove, onClearAll }) {
  if (!items.length) return null;

  return (
    <div className="active-filters" aria-label="Active filters">
      <ul>
        {items.map((item) => (
          <li key={`${item.key}:${item.value ?? ''}`}>
            <button
              type="button"
              className="filter-chip"
              onClick={() => onRemove(item)}
              aria-label={`Remove filter: ${item.label}`}
            >
              {item.label}
              <span aria-hidden="true">✕</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="link-btn" onClick={onClearAll}>
        Clear all filters
      </button>
    </div>
  );
}
