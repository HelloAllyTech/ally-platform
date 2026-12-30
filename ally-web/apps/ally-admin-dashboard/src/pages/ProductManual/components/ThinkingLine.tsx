import React, { useEffect, useState } from "react";

import { motion } from "framer-motion";

import { en } from "@constants";

import { useReducedMotionPreference } from "../../../motion/index";

/** "Thinking · 12 s", counting only while the turn runs (§4.12). Dots breathe, unless reduced. */
export const ThinkingLine: React.FC<{ label?: (s: number) => string }> = ({ label }) => {
  const reduced = useReducedMotionPreference();
  const copy = en.roadmapV2.draft;
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span
      className="inline-flex items-center gap-2 text-sm text-typography-secondary"
      role="status"
    >
      <span className="inline-flex gap-0.5" aria-hidden>
        {[0, 1, 2].map(i => (
          <motion.span
            key={i}
            className="block h-1.5 w-1.5 rounded-full bg-typography-secondary"
            animate={reduced ? { opacity: 0.6 } : { opacity: [0.3, 1, 0.3] }}
            transition={
              reduced ? { duration: 0 } : { duration: 1.2, repeat: Infinity, delay: i * 0.2 }
            }
          />
        ))}
      </span>
      {(label ?? copy.thinking)(seconds)}
    </span>
  );
};
