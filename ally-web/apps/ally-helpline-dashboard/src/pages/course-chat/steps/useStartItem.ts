import { useCallback, useEffect, useState } from "react";

import { useStartTrackItemMutation } from "@api";
import { StartTrackItemResponse } from "@types";

/**
 * Open a course item through the course's own route, exactly as the step-by-step player does, and
 * hold what it returns. `auto` opens it at once; otherwise the caller opens it when the learner
 * asks (opening some items has an effect of its own, so they are never opened just to look).
 */
export const useStartItem = (itemId: string, auto: boolean) => {
  const [startTrackItem] = useStartTrackItemMutation();
  const [payload, setPayload] = useState<StartTrackItemResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [isStarting, setIsStarting] = useState(false);

  const start = useCallback(async (): Promise<StartTrackItemResponse | null> => {
    setFailed(false);
    setIsStarting(true);
    try {
      const fresh = await startTrackItem({ itemId }).unwrap();
      setPayload(fresh);
      return fresh;
    } catch {
      setFailed(true);
      return null;
    } finally {
      setIsStarting(false);
    }
  }, [itemId, startTrackItem]);

  useEffect(() => {
    if (auto) void start();
    // Once per item: a re-render must not reopen it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  return { payload, failed, isStarting, start };
};
