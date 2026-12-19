import { Flame } from "lucide-react";

/** Consecutive-days streak with a plain-text count. */
export function Streak({ days }: { days: number }) {
  return (
    <span className="ds-type-label inline-flex items-center gap-ds-1 rounded-ds-full bg-ds-warning-bg px-ds-3 py-ds-1 text-ds-warning">
      <Flame aria-hidden className="h-4 w-4" />
      {days} {days === 1 ? "day" : "days"}
    </span>
  );
}

/** Earned or locked badge. Locked badges say so in text. */
export function Badge({
  name,
  earned,
  description,
}: {
  name: string;
  earned: boolean;
  description?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center gap-ds-1 rounded-ds-card border border-ds-line p-ds-4 text-center ${earned ? "bg-ds-accent-soft" : "bg-ds-sunken opacity-70"}`}
    >
      <p className="ds-type-label text-ds-ink">{name}</p>
      {description && <p className="ds-type-caption text-ds-muted">{description}</p>}
      <p className="ds-type-caption font-semibold text-ds-ink-2">{earned ? "Earned" : "Locked"}</p>
    </div>
  );
}
