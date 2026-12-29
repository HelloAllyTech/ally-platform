/**
 * PostHog events for learner course actions.
 *
 * Keep event names lowercase and dotted, with the completed action in the
 * past tense. Capture these only after the backend knows the outcome.
 */
export const TRACK_ANALYTICS_EVENTS = {
  /** A learner's spoken journal clip was transcribed or transcription failed. */
  JOURNAL_DICTATION_COMPLETED: 'course.journal_dictation_completed',
} as const;
