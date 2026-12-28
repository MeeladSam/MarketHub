// src/components/common/ErrorState.jsx
export default function ErrorState({
  title = 'Something went wrong',
  message = 'We couldn’t load this page.',
  onRetry,
  standalone = false,
}) {
  return (
    <div className={`state state--error ${standalone ? 'state--standalone' : ''}`} role="alert">
      <h2>{title}</h2>
      <p>{message}</p>
      {onRetry && (
        <button type="button" className="btn btn--primary" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
