// src/components/search/ProductFilters.jsx
import { useEffect, useState } from 'react';
import { AVAILABILITY, RATING_OPTIONS } from '../../services/search/searchRequest.js';
import { formatPrice } from '../../utils/data.js';

export default function ProductFilters({
  id = 'store-filters',
  facets,
  filters,
  isOpen,
  hasActive,
  onToggleCategory,
  onPriceChange,
  onRatingChange,
  onAvailabilityChange,
  onClearAll,
  onClose,
}) {
  const categories = facets?.categories ?? [];
  const bounds = facets?.price ?? { min: 0, max: 0 };

  const [min, setMin] = useState(filters.minPrice ?? '');
  const [max, setMax] = useState(filters.maxPrice ?? '');

  useEffect(() => {
    setMin(filters.minPrice ?? '');
    setMax(filters.maxPrice ?? '');
  }, [filters.minPrice, filters.maxPrice]);

  const submitPrice = (e) => {
    e.preventDefault();
    onPriceChange(min, max);
  };

  return (
    <aside id={id} className={`sf-filters ${isOpen ? 'is-open' : ''}`} aria-label="Product filters">
      <div className="sf-filters__head">
        <h3>Filters</h3>
        {hasActive && (
          <button type="button" className="link-btn" onClick={onClearAll}>
            Clear all
          </button>
        )}
        <button type="button" className="sf-filters__close" onClick={onClose} aria-label="Close filters">
          ✕
        </button>
      </div>

      <fieldset className="filter-group">
        <legend>Category</legend>
        {categories.length === 0 && <p className="filter-empty">No categories</p>}
        {categories.map(({ value, count }) => {
          const checked = filters.categories.includes(value);
          return (
            <label key={value} className={`check ${!checked && count === 0 ? 'is-disabled' : ''}`}>
              <input
                type="checkbox"
                checked={checked}
                disabled={!checked && count === 0}
                onChange={() => onToggleCategory(value)}
              />
              <span>{value}</span>
              <em>{count}</em>
            </label>
          );
        })}
      </fieldset>

      <form className="filter-group" onSubmit={submitPrice}>
        <legend>Price range</legend>
        <div className="price-inputs">
          <label>
            <span className="visually-hidden">Minimum price</span>
            <input
              type="number"
              min="0"
              inputMode="numeric"
              placeholder={`Min ${formatPrice(bounds.min)}`}
              value={min}
              onChange={(e) => setMin(e.target.value)}
            />
          </label>
          <span aria-hidden="true">–</span>
          <label>
            <span className="visually-hidden">Maximum price</span>
            <input
              type="number"
              min="0"
              inputMode="numeric"
              placeholder={`Max ${formatPrice(bounds.max)}`}
              value={max}
              onChange={(e) => setMax(e.target.value)}
            />
          </label>
        </div>
        <button type="submit" className="btn btn--ghost btn--sm">
          Apply price
        </button>
      </form>

      <fieldset className="filter-group">
        <legend>Rating</legend>
        <label className="check">
          <input
            type="radio"
            name="min-rating"
            checked={filters.minRating === null}
            onChange={() => onRatingChange(null)}
          />
          <span>Any rating</span>
        </label>
        {RATING_OPTIONS.map((opt) => (
          <label key={opt.value} className="check">
            <input
              type="radio"
              name="min-rating"
              checked={filters.minRating === opt.value}
              onChange={() => onRatingChange(opt.value)}
            />
            <span>
              <span className="check__stars" aria-hidden="true">
                ★
              </span>{' '}
              {opt.label}
            </span>
          </label>
        ))}
      </fieldset>

      <fieldset className="filter-group">
        <legend>Availability</legend>
        <label className="check">
          <input
            type="checkbox"
            checked={filters.availability === AVAILABILITY.IN_STOCK}
            onChange={(e) => onAvailabilityChange(e.target.checked ? AVAILABILITY.IN_STOCK : AVAILABILITY.ALL)}
          />
          <span>In stock only</span>
        </label>
      </fieldset>
    </aside>
  );
}