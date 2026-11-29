/** Who wrote a transcript row. */
export enum AssistantCopilotRole {
  USER = 'user',
  ASSISTANT = 'assistant',
}

/** Where a decision note came from. */
export enum DecisionNoteSource {
  /** The copilot recorded it from the conversation. */
  COPILOT = 'copilot',
  /** A person wrote or edited it. */
  PERSON = 'person',
  /** Seeded from an existing assistant's configuration (P7). */
  SEED = 'seed',
}

/** What a change event changed. */
export enum ChangeArea {
  SETTING = 'setting',
  KNOWLEDGE = 'knowledge',
  /** Going live, pausing, a helpline confirmation: listed, never undone here. */
  ACTIVITY = 'activity',
  /** Support access granted or revoked. */
  ACCESS = 'access',
}

/** Where a change was made. */
export enum ChangeOrigin {
  FORM = 'form',
  COPILOT = 'copilot',
  UPLOAD = 'upload',
  SYSTEM = 'system',
}

/** Who made it: a person (by hand, or by confirming a copilot card), the copilot, the system. */
export enum ChangeActor {
  PERSON = 'person',
  COPILOT = 'copilot',
  SYSTEM = 'system',
}

/**
 * Whether customers see it: `live` (applied), `waiting` (staged on a live assistant until Apply),
 * then `applied` or `discarded`.
 */
export enum ChangeState {
  LIVE = 'live',
  WAITING = 'waiting',
  DISCARDED = 'discarded',
  APPLIED = 'applied',
}
