import { baseAPI } from "@api";
import { TAG_TYPES } from "@constants";

import type { Middleware } from "@reduxjs/toolkit";

/** Mutations that can't change the checklist, or that write it themselves. */
const QUIET = new Set(["markChecklist"]);

/**
 * UX3 (U15): every change that can affect the checklist refreshes it, the ring, NEXT, the header
 * and the go-live list at once. Rather than each mutation naming the checklist (and the many that
 * take a draft id, not the assistant's, never could), any successful change to the API refetches
 * the checklist and gate queries that are open. Only open ones refetch, so it costs one or two
 * small reads after a save.
 */
export const checklistRefresh: Middleware = store => next => action => {
  const result = next(action);
  const a = action as { type?: string; meta?: { arg?: { endpointName?: string } } };
  if (
    a.type === `${baseAPI.reducerPath}/executeMutation/fulfilled` &&
    !QUIET.has(a.meta?.arg?.endpointName ?? "")
  ) {
    store.dispatch(baseAPI.util.invalidateTags([TAG_TYPES.CHECKLIST]));
  }
  return result;
};
