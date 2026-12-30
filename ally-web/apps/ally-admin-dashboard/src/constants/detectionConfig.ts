/**
 * Constants for Event Detection Config
 * Centralizes all detection config related constants
 */

export const DETECTION_CONFIG_FIELDS = {
  MAX_OCCURRENCES: "maxOccurrences",
  MIN_GAP_TIME: "minGapTime",
  START_TIME: "startTime",
  END_TIME: "endTime",
  MIN_SCORE: "minScore",
  MAX_SCORE: "maxScore",
  MIN_TRIGGER_COUNT: "occurrenceInterval",
} as const;

/**
 * Array of all detection config field IDs for easy iteration
 */
export const DETECTION_CONFIG_FIELD_IDS = Object.values(DETECTION_CONFIG_FIELDS);
