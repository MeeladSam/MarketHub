// src/components/common/EmptyState.jsx
export default function EmptyState({ title, message, action }) {
  return (
    <div className="empty">
      <div className="empty__icon" aria-hidden="true">
        🔍
      </div>
      <h3>{title}</h3>
      <p>{message}</p>
      {action}
    </div>
  );
}