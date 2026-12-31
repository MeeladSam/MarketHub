// src/components/common/Thumb.jsx
/** Image with an initials placeholder when the API has no image (null). */
export default function Thumb({ src, alt = '', label = '', className = '', loading = 'lazy' }) {
  if (src) return <img className={className} src={src} alt={alt} loading={loading} />;

  const initial = (label.trim()[0] ?? '?').toUpperCase();
  return (
    <span
      className={`thumb-fallback ${className}`.trim()}
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : 'true'}
    >
      {initial}
    </span>
  );
}
