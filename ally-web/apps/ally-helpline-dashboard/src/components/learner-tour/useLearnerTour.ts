import { useCallback } from "react";

import { useSelector } from "react-redux";

import { useGetLearnerToursQuery, useMarkLearnerTourSeenMutation } from "@api";
import { RootState } from "@store";

import { isLearnerOnly } from "./tours";

/**
 * Whether to show one learner tour now, and how to close it. Pass null while
 * the screen is not ready (the item is still loading): nothing opens. Shows
 * only to learners, only once the seen list has loaded (never a flash for
 * someone who has seen it), and closing it — Done, Skip or ✕ — marks it seen.
 */
export const useLearnerTour = (tourKey: string | null) => {
  const user = useSelector((state: RootState) => state.user.user);
  const eligible = isLearnerOnly(user);
  const { data } = useGetLearnerToursQuery(undefined, { skip: !eligible });
  const [markSeen] = useMarkLearnerTourSeenMutation();

  const open = eligible && !!tourKey && !!data && !data.seen.includes(tourKey);

  const close = useCallback(() => {
    if (tourKey) markSeen(tourKey);
  }, [markSeen, tourKey]);

  return { open, close };
};
