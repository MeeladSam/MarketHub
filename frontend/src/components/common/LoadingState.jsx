// src/components/common/LoadingState.jsx
export default function LoadingState({ label = 'Loading…', standalone = false }) {
  return (
    <div className={`state ${standalone ? 'state--standalone' : ''}`} role="status">
      <span className="spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}
