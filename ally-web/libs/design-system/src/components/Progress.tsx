/** Determinate progress. `value` is 0–100. The label is required: it is what screen readers announce. */
export function Progress({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="flex flex-col gap-ds-1">
      <div className="ds-type-caption flex justify-between text-ds-muted">
        <span>{label}</span>
        <span>{v}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
        className="h-2 overflow-hidden rounded-ds-full bg-ds-sunken"
      >
        <div
          className="h-full rounded-ds-full bg-ds-accent transition-[width] duration-ds-slow ease-ds-liquid"
          style={{ width: `${v}%` }}
        />
      </div>
    </div>
  );
}
