export interface OrbProps {
  /** Width and height in pixels. */
  size?: number;
  /** Breathes faster while the assistant is reading, building or checking. */
  working?: boolean;
  /** Holds still (a mark that is not alive, e.g. on an error screen). */
  still?: boolean;
}

/**
 * The assistant's mark: a glowing accent sphere that breathes beside its lines and while it works.
 * Decorative; the text beside it speaks. It holds still when the person asks for reduced motion.
 * Drawn with CSS only, so a page that must stay small can use it without any animation library.
 */
export function Orb({ size = 28, working = false, still = false }: OrbProps) {
  return (
    <span
      aria-hidden
      data-working={working}
      className={`inline-block flex-none rounded-full bg-[radial-gradient(circle_at_35%_30%,white_0%,color-mix(in_srgb,var(--ds-accent)_35%,white)_28%,var(--ds-accent)_62%,color-mix(in_srgb,var(--ds-accent)_70%,black)_100%)] ${
        still
          ? ""
          : working
            ? "animate-ds-breathe-fast motion-reduce:animate-none"
            : "animate-ds-breathe motion-reduce:animate-none"
      }`}
      style={{ width: size, height: size }}
    />
  );
}
