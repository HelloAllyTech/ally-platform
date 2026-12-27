import type { ReactNode } from "react";

export interface ScenarioDetailsCardProps {
  coverImage: string;
  coverVideo?: string;
  /** ScenarioDifficultyLevel enum value (EASY/MEDIUM/HARD); rendered as a chip. */
  difficultyLevel?: string;
  isStarting: boolean;
  longDescription?: string;
  /** Narration of the description; the listen button shows only when present. */
  descriptionAudioUrl?: string | null;
  /** Time limit as "HH:MM:SS" (set only for timed scenarios); rendered as a duration chip. */
  maxTimeValue?: string;
  onStart: () => void;
  title: string;
  noCredits?: boolean;
  triggerWarnings?: TriggerChipItemWarning[];
  /**
   * How many times the learner has completed this scenario. Drives the
   * "Completed" chip and switches the CTA to "Practise again". Undefined or
   * 0 leaves the card exactly as it was.
   */
  attemptCount?: number;
  /**
   * Choices that shape the session (its language), shown in the footer right
   * above Start so they are seen at the moment of starting, not missed above
   * the card.
   */
  beforeStart?: ReactNode;
}

export interface TriggerChipItemWarning {
  id: number;
  name: string;
}
