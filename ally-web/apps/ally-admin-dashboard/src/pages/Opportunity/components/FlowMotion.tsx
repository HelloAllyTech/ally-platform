import React from "react";

import { motion } from "framer-motion";

import { motionTransition, useReducedMotionPreference } from "../../../motion/index";

/**
 * A check's mark: an open circle, and a ✓ that draws in when it's met and un-draws on Not quite
 * (moderate). Reduced: the ✓ fades.
 */
export const DrawnCheck: React.FC<{ met: boolean; size?: number; className?: string }> = ({
  met,
  size = 20,
  className = "",
}) => {
  const reduced = useReducedMotionPreference();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      className={`shrink-0 ${met ? "text-success-600" : "text-typography-secondary"} ${className}`}
      aria-hidden
    >
      <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <motion.path
        d="M6 10.5l2.6 2.6L14.2 7.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={false}
        animate={
          reduced
            ? { opacity: met ? 1 : 0, pathLength: 1 }
            : { pathLength: met ? 1 : 0, opacity: met ? 1 : 0 }
        }
        transition={motionTransition("moderate", "productive", reduced)}
        data-met={met || undefined}
      />
    </svg>
  );
};

/** Two gentle 4 px shakes for a failed send; nothing under reduced motion (Retry carries it). */
export const shakeAnimation = (reduced: boolean, failed: boolean) =>
  failed && !reduced ? { x: [0, -4, 4, -4, 4, 0] } : { x: 0 };
