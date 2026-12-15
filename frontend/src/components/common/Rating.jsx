// src/components/common/Rating.jsx
export default function Rating({ value, count }) {
  const pct = Math.max(0, Math.min(100, (value / 5) * 100));
  return (
    <span className="rating" aria-label={`Rated ${value} out of 5`}>
      <span className="rating__stars" aria-hidden="true">
        ★★★★★
        <span className="rating__fill" style={{ width: `${pct}%` }}>
          ★★★★★
        </span>
      </span>
      <span className="rating__value">{value.toFixed(1)}</span>
      {count != null && <span className="rating__count">({count.toLocaleString()})</span>}
    </span>
  );
}