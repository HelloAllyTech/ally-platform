import { motion, useReducedMotion } from "framer-motion";

export interface OrbProps {
  /** Width and height in pixels. */
  size?: number;
  /** Breathes faster while the assistant is reading, building or checking. */
  working?: boolean;
}

/**
 * The assistant's mark: a breathing accent sphere beside its lines and while it works. Decorative;
 * the text beside it speaks. It holds still when the person asks for reduced motion.
 */
export function Orb({ size = 28, working = false }: OrbProps) {
  const reduced = useReducedMotion();
  return (
    <motion.span
      aria-hidden
      data-working={working}
      className="inline-block flex-none rounded-ds-full bg-ds-accent ring-4 ring-ds-accent-soft"
      style={{ width: size, height: size }}
      animate={reduced ? undefined : { scale: [1, 1.07, 1] }}
      transition={
        reduced ? undefined : { duration: working ? 1.4 : 3.2, repeat: Infinity, ease: "easeInOut" }
      }
    />
  );
}
