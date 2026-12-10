import { useCallback, useEffect, useRef, useState } from "react";

import { prefKey, readPref, writePref } from "../shellPrefs";
import { useHubSignedIn } from "../useHubSignedIn";

/** How many times a hint shows before the placeholder carries it (board F §5). */
export const HINT_USES = 2;

/**
 * A hint that explains the Hub, shown the first `uses` times a person uses what it explains, then
 * gone (board F §5; guidance goes once the person has acted on it [FP-1263]). Counted per person
 * and per hint in this browser. Call `used()` when the person acts with the hint on screen (a
 * send); it counts once per call and only while the hint shows.
 *
 * Labels that change what a button does are not hints: never put those behind this.
 */
export const useHintOnce = (
  hint: string,
  uses = HINT_USES,
): { show: boolean; used: () => void } => {
  const { userId } = useHubSignedIn();
  const key = prefKey(`hint-${hint}`, userId);
  const [count, setCount] = useState(() => Number(readPref(key, 0)) || 0);
  useEffect(() => setCount(Number(readPref(key, 0)) || 0), [key]);
  const countRef = useRef(count);
  countRef.current = count;
  const used = useCallback(() => {
    if (countRef.current >= uses) return;
    const next = countRef.current + 1;
    countRef.current = next;
    writePref(key, next);
    setCount(next);
  }, [key, uses]);
  return { show: count < uses, used };
};
