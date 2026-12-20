import Modal from './Modal.jsx';

export function Card({ title, children, actions, className = '' }) {
  return (
    <section className={`card admin-card ${className}`.trim()}>
      {(title || actions) && (
        <div className="admin-card__head">
          {title && <h2 className="admin-card__title">{title}</h2>}
          {actions && <div className="admin-card__actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Btn({ tone = 'default', children, ...props }) {
  const cls = tone === 'primary' ? '' : tone === 'ghost' ? 'ghost' : tone === 'danger' ? 'danger' : 'secondary';
  return <button type="button" className={cls} {...props}>{children}</button>;
}

export function Chip({ tone = 'default', children }) {
  return <span className={`admin-chip admin-chip--${tone}`}>{children}</span>;
}

export function Skeleton({ rows = 3 }) {
  return (
    <div className="admin-skeleton" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="admin-skeleton__bar" />)}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="admin-state admin-state--error" role="alert">
      <p>{message || 'Something went wrong while loading this view.'}</p>
      {onRetry && <Btn onClick={onRetry}>Try again</Btn>}
    </div>
  );
}

export function EmptyState({ children }) {
  return <div className="admin-state">{children || 'Nothing to show here yet.'}</div>;
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="admin-tabs" role="tablist" aria-label="Admin sections">
      {tabs.map((tab) => (
        <button key={tab.id} type="button" role="tab" aria-selected={active === tab.id} className={`admin-tab${active === tab.id ? ' admin-tab--active' : ''}`} onClick={() => onChange(tab.id)}>
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Menu({ label, items }) {
  return (
    <details className="admin-menu">
      <summary aria-label={label}>Actions</summary>
      <div className="admin-menu__list" role="menu">
        {items.map((item) => (
          <button key={item.label} type="button" role="menuitem" className={item.danger ? 'admin-menu__item admin-menu__item--danger' : 'admin-menu__item'} onClick={item.onSelect}>
            {item.label}
          </button>
        ))}
      </div>
    </details>
  );
}

export function FormDialog({ open, title, onClose, onSubmit, children, submitLabel = 'Save', busy = false, destructive = false }) {
  return (
    <Modal open={open} titleId="admin-dialog-title" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="admin-form">
        <h2 id="admin-dialog-title">{title}</h2>
        {children}
        <div className="modal-actions">
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className={destructive ? 'danger' : ''} disabled={busy}>{busy ? 'Working…' : submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}
