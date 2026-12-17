// src/components/common/Notice.jsx
const ICONS = { success: '✓', error: '!', info: 'i' };

export default function Notice({ type = 'info', children, onDismiss }) {
  return (
    <div className={`notice notice--${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <span className="notice__icon" aria-hidden="true">
        {ICONS[type]}
      </span>
      <div className="notice__text">{children}</div>
      {onDismiss && (
        <button type="button" className="notice__close" onClick={onDismiss} aria-label="Dismiss message">
          ✕
        </button>
      )}
    </div>
  );
}