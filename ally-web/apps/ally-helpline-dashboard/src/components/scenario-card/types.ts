export interface ScenarioCardProps {
  coverImage: string;
  description: string;
  onClick: () => void;
  title: string;
  isComingSoon?: boolean;
  totalScenarios?: number;
  completedScenarios?: number;
  triggerWarnings?: TriggerChipItemWarning[];
  isPathway?: boolean; // New prop for pathway check
  simulationCount?: number; // New prop for simulation count
  /**
   * How many times the learner has completed this scenario. Only meaningful
   * for a standalone scenario — pathways, cases and courses show progress via
   * `totalScenarios`/`completedScenarios` instead. Undefined or 0 = no badge.
   */
  attemptCount?: number;
  /**
   * A short label in the cover's top-left corner, e.g. "Lab roleplay" or "Being updated" for a
   * released Roleplay Lab roleplay. Absent: none.
   */
  badge?: string;
  /**
   * A course's due date from the learner's organisation (ISO). Shown under the
   * simulation count until the course is finished.
   */
  dueAt?: string | null;
  /** Whether the course is finished; a finished course shows no due date. */
  isComplete?: boolean;
}

export interface TriggerChipItemWarning {
  id: number;
  name: string;
}
