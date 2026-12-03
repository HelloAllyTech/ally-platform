/**
 * The daily email's pairs (ally-be `POST /v1/roadmap/pairs/:pickId/pick`). Each person gets three
 * pairs of ideas a weekday; a tap on one card opens it full screen and records it as their pick.
 */

/** Shirt size, as the idea row stores it. */
export type RoadmapPairEffort = "s" | "m" | "l" | "xl" | "xxl";

/** One idea of a pair, as much as the full-screen card shows. */
export interface RoadmapPairIdea {
  /** The opportunity's uuid. */
  id: string;
  /** Stored form, `OPP-0972`. */
  code: string;
  /** How people see it, `IDEA-0972`. */
  displayCode: string;
  title: string;
  /** The rest of the idea's text, newlines kept; null when the title is all there is. */
  body: string | null;
  effort: RoadmapPairEffort | null;
  /** The product goal it is filed under, shown as its area. */
  productGoal: string;
  stage: string;
}

/**
 * `recorded`: a first pick. `changed`: the other card was the pick until now. `unchanged`: the same
 * card again (a reload). `expired`: the pair is older than 14 days and nothing was recorded.
 */
export type RoadmapPairPickOutcome = "recorded" | "changed" | "unchanged" | "expired";

export interface RoadmapPairPickResponse {
  pickId: string;
  outcome: RoadmapPairPickOutcome;
  /** Which pair of that day's email, 1-based. */
  slot: number;
  pairsThatDay: number;
  /** The business-timezone (IST) day the email went out, `YYYY-MM-DD`. */
  sentOn: string;
  /** The idea in the URL: the one shown full screen. */
  chosen: RoadmapPairIdea;
  /** The other idea in the pair. */
  other: RoadmapPairIdea;
}

export interface RoadmapPairPickRequest {
  pickId: string;
  opportunityId: string;
}

/**
 * Roadmap → Voting (ally-be `GET /v1/roadmap/pairs/next`): one pair at a time. Answered with the
 * same pick call as the email's cards, or skipped.
 */
export interface RoadmapVotingPair {
  /** Pass to the pick and skip calls. */
  pickId: string;
  /** The left card. */
  a: RoadmapPairIdea;
  /** The right card. */
  b: RoadmapPairIdea;
}

export interface RoadmapVotingState {
  /** The first pair; null only while fewer than two ideas are open for votes. */
  pair: RoadmapVotingPair | null;
  /**
   * The pairs to answer now, up to the `count` asked for (a laptop's board asks for five), kept
   * full as pairs are answered. Absent from an older server, which sends `pair` alone.
   */
  pairs?: RoadmapVotingPair[];
  /** Pairs answered or skipped today, from the email or this tab. */
  answeredToday: number;
}

/** `skipped`: recorded. `unchanged`: the pair was already picked or skipped. */
export interface RoadmapPairSkipResponse {
  pickId: string;
  outcome: "skipped" | "unchanged";
}
