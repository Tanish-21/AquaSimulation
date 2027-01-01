export function renderStatusBadge(status) {
  if (status.tone === 'neutral') {
    return (
      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant text-label-sm font-semibold">
        <span>{status.label}</span>
      </span>
    );
  }
  if (status.tone === 'error') {
    return (
      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-light-error-container text-light-on-error-container text-label-sm font-semibold">
        <span className="material-symbols-outlined text-label-md" aria-hidden="true">
          error
        </span>
        <span>{status.label}</span>
      </span>
    );
  }
  if (status.tone === 'warning') {
    return (
      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-warning-container text-on-warning-container text-label-sm font-semibold">
        <span className="material-symbols-outlined text-label-md" aria-hidden="true">
          warning
        </span>
        <span>{status.label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-label-sm font-semibold">
      <span className="material-symbols-outlined text-label-md" aria-hidden="true">
        check_circle
      </span>
      <span>{status.label}</span>
    </span>
  );
}

export default function SensorCard({ icon, iconColorClass, title, value, unit, status }) {
  return (
    <article className="h-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-4 shadow-sm flex flex-col justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <span className={`material-symbols-outlined text-headline-md ${iconColorClass}`} aria-hidden="true">
          {icon}
        </span>
        <h3 className="font-title text-title-md text-light-on-surface">{title}</h3>
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className="font-display text-display-lg text-light-on-surface tabular-nums">
          {value}
        </span>
        <span className="text-body-md text-light-on-surface-variant">{unit}</span>
      </div>
      <div>{renderStatusBadge(status)}</div>
    </article>
  );
}
