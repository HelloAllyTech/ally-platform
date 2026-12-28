import { TrackItemType } from 'src/track/type/track.type';

/** Course Lab's build agent: limits on what one build may spend. */
export const COURSE_LAB_BUILDER = {
  /** Model passes in one turn (one message from the person). */
  MAX_PASSES_PER_TURN: 20,
  /** Model passes over the whole build: the spend cap. */
  MAX_PASSES_PER_BUILD: 120,
  MAX_TOKENS: 16_000,
  PASS_TIMEOUT_MS: 180_000,
  /** What a tool hands back to the model, at most. */
  MAX_TOOL_RESULT_CHARS: 20_000,
  MIN_BRIEF_CHARS: 20,
  MAX_MESSAGE_CHARS: 8_000,
  /** A "working" build untouched this long, and not running here, died with a restart. */
  STALE_AFTER_MS: 10 * 60_000,
} as const;

/** The item types the build agent writes (video and case need real assets first). */
export const COURSE_LAB_ITEM_TYPES: TrackItemType[] = [
  TrackItemType.ARTICLE,
  TrackItemType.QUIZ,
  TrackItemType.ROLEPLAY,
  TrackItemType.JOURNAL,
];
