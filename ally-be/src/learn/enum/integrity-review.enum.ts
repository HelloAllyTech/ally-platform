/** The one flag a reviewed session carries, strongest first. */
export enum IntegrityFlag {
  /** The text rules found words only an AI would say. */
  AI_CONFIRMED = 'ai_confirmed',
  /** Both reads say an AI. */
  AI_LIKELY = 'ai_likely',
  /** Both reads say the learner was helped, and the second says by a person. */
  OUTSIDE_HELP = 'outside_help',
  /** One signal only: one read, or a suspicious timing or wording pattern. */
  WORTH_LISTENING = 'worth_listening',
  NO_SIGNS = 'no_signs',
  /** Too little said to judge, or every attempt to check failed. */
  NOT_CHECKED = 'not_checked',
}

export enum IntegrityReviewStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  DONE = 'done',
}
