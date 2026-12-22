import { cx } from "../lib/cx";

export type AvatarSize = "sm" | "md" | "lg";
const SIZE: Record<AvatarSize, string> = {
  sm: "h-6 w-6 ds-type-caption",
  md: "h-8 w-8 ds-type-body-compact",
  lg: "h-12 w-12 ds-type-h4",
};

export const initialsOf = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = Array.from(parts[0])[0];
  const last = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : "";
  return (first + last).toLocaleUpperCase();
};

/** Initials on a soft accent disc. The name is announced to screen readers. */
export function Avatar({ name, size = "md" }: { name: string; size?: AvatarSize }) {
  return (
    <span
      role="img"
      aria-label={name}
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-ds-full bg-ds-accent-soft font-semibold text-ds-accent",
        SIZE[size],
      )}
    >
      <span aria-hidden>{initialsOf(name)}</span>
    </span>
  );
}
