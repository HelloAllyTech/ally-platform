import { useCallback, useEffect, useRef, useState } from "react";

/** How long Ally "types" before her next message shows. Long enough to read as a reply, short enough not to wait on. */
export const TYPING_MS = 650;

/**
 * Which of `count` wordings to use for a thing, by its id: the same one every time that thing is
 * shown (so a reload does not reword what Ally already said), different from one part to the next.
 */
export const variantFor = (seed: string, count: number): number => {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return (hash % count) + 1;
};

/** The pairs of replies offered under a reading, turn about, so the learner is not pressing one word all course. */
const CHIP_PAIRS: [string, string][] = [
  ["gotIt", "next"],
  ["goOn", "okay"],
];

/** The two reply keys offered after the message at `index`. */
export const chipKeysFor = (index: number): [string, string] =>
  CHIP_PAIRS[index % CHIP_PAIRS.length];

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A short pause, with Ally shown typing, before something she says appears. Skipped for people
 * who ask for reduced motion, and never left running after the part is closed.
 */
export const useTypingPause = () => {
  const [typing, setTyping] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const after = useCallback((then: () => void) => {
    if (prefersReducedMotion()) {
      then();
      return;
    }
    setTyping(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setTyping(false);
      then();
    }, TYPING_MS);
  }, []);

  return { typing, after };
};
