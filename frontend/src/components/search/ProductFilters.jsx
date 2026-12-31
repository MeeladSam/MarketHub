import { useState } from 'react';
import { AVAILABILITY } from '../../services/search/searchRequest.js';
import { formatMoney } from '../../utils/format.js';

export default function ProductFilters({
  currency,
  id = 'store-filters',
  facets,
  filters,
  isOpen,
  hasActive,
  onToggleCategory,
  onPriceChange,
  onAvailabilityChange,
  onClearAll,
  onClose,
}) {
  const formatPrice = value => formatMoney(value, currency);
  const categories = facets?.categories ?? [];
  const bounds = facets?.price ?? { min: 0, max: 0 };

  const [min, setMin] = useState(filters.minPrice ?? '');
  const [max, setMax] = useState(filters.maxPrice ?? '');

  const submitPrice = (event) => {
    event.preventDefault();
    onPriceChange(min, max);
  };

  return (
    <aside
      id={id}
      className={`sf-filters ${isOpen ? 'is-open' : ''}`}
      aria-label="Product filters"
    >
      <div className="sf-filters__head">
        <h3>Filters</h3>

        {hasActive && (
          <button type="button" className="link-btn" onClick={onClearAll}>
            Clear all
          </button>
        )}

        <button
          type="button"
          className="sf-filters__close"
          onClick={onClose}
          aria-label="Close filters"
        >
          ×
        </button>
      </div>

      <fieldset className="filter-group">
        <legend>Category</legend>

        {categories.length === 0 && (
          <p className="filter-empty">No categories</p>
        )}

        {categories.map(({ value, count }) => {
          const checked = filters.categories.includes(value);

          return (
            <label
              key={value}
              className={`check ${
                !checked && count === 0 ? 'is-disabled' : ''
              }`}
            >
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

      <fieldset className="filter-group">
        <legend>Price range</legend>

        <form onSubmit={submitPrice}>
          <div className="price-inputs">
            <label>
              <span className="visually-hidden">Minimum price</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder={`Min ${formatPrice(bounds.min)}`}
                value={min}
                onChange={(event) => setMin(event.target.value)}
              />
            </label>

            <span aria-hidden="true">–</span>

            <label>
              <span className="visually-hidden">Maximum price</span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder={`Max ${formatPrice(bounds.max)}`}
                value={max}
                onChange={(event) => setMax(event.target.value)}
              />
            </label>
          </div>

          <button type="submit" className="btn btn--ghost btn--sm">
            Apply price
          </button>
        </form>
      </fieldset>

      <fieldset className="filter-group">
        <legend>Availability</legend>

        <label className="check">
          <input
            type="checkbox"
            checked={filters.availability === AVAILABILITY.IN_STOCK}
            onChange={(event) =>
              onAvailabilityChange(
                event.target.checked
                  ? AVAILABILITY.IN_STOCK
                  : AVAILABILITY.ALL
              )
            }
          />
          <span>In stock only</span>
        </label>
      </fieldset>
    </aside>
  );
}
