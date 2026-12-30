import { ReactNode } from "react";

import { TrackDetailItem } from "@types";

/** What every part of a chat course is given. */
export interface StepProps {
  trackId: string;
  item: TrackDetailItem;
  /** The course's reading language. */
  languageCode?: string | null;
  /** Where the conversation had got to in this part, from the last visit (0 = the start). */
  initialStep: number;
  /** The conversation moved on inside this part. */
  onStep: (step: number) => void;
  /** The learner is ready for the next part. */
  onNext: () => void;
  /** Whether a next part is open (the course's own order decides). */
  hasNext: boolean;
  /**
   * What the learner asked Ally while at a given step, to show in place. `andLater` also takes
   * everything asked at later steps (and anything with no step), for the last thing on screen.
   */
  askedAt: (step: number, andLater?: boolean) => ReactNode;
}
