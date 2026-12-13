import type { RoleplayLabCommentSpeaker } from '../entity/roleplay-lab-comment.entity';
import type {
  RoleplayLabActivityEntry,
  RoleplayLabTranscriptLine,
} from '../entity/roleplay-lab-run.entity';

/**
 * A roleplay the Roleplay Lab can play, as ally-ai-learn's catalog describes it
 * (`GET /api/v1/roleplay-lab/roleplays`, from each roleplay's manifest in
 * `ally-ai-learn/app/core/roleplay_lab/contract.py`). ally-be stores none of
 * the manifest; it adds how often each roleplay was played and reviewed.
 */
export interface RoleplayLabCastMember {
  name: string;
  role: string;
  /** hot: the player waits on it. warm: after a turn, beside the reply. cold: outside the session. */
  lane: 'hot' | 'warm' | 'cold';
}

export interface RoleplayLabRoleplay {
  id: string;
  /** `LAB-001`: what staff and Claude Code call it. Absent from an older worker. */
  code?: string;
  version: string;
  title: string;
  summary: string;
  trains: string[];
  languages: string[];
  cast: RoleplayLabCastMember[];
  budgets: {
    first_audio_p95_s: number;
    model_calls_per_learner_turn: number;
  };
  /** Runs recorded under its code, and feedback and comments left on them (added by ally-be). */
  runCount?: number;
  feedbackCount?: number;
  commentCount?: number;
}

export interface RoleplayLabCatalog {
  roleplays: RoleplayLabRoleplay[];
}

/** What the tab needs to join the room the worker was dispatched into. */
export interface RoleplayLabSession {
  token: string;
  roomName: string;
  serverUrl: string;
  language: string;
  roleplay: RoleplayLabRoleplay;
  /** The run recorded for this session (`LAB-001-R12`). */
  runId: string;
  runRef: string;
}

export interface RoleplayLabPerson {
  id: number;
  name: string;
}

/** A run as the Lab tab lists it. */
export interface RoleplayLabRunSummary {
  id: string;
  /** `LAB-001-R12`. */
  ref: string;
  runNumber: number;
  roleplayId: string;
  roleplayCode: string | null;
  roleplayTitle: string;
  roleplayVersion: string;
  language: string;
  /** Null in the MCP (no names leave the admin) and once the user is deleted. */
  playedBy: RoleplayLabPerson | null;
  startedAt: string;
  endedAt: string | null;
  durationS: number | null;
  endReason: string | null;
  /** False until the worker's log arrives (or when it never did). */
  hasLog: boolean;
  feedbackCount: number;
  averageRating: number | null;
  /** Comments on words in its conversation. */
  commentCount: number;
}

export interface RoleplayLabFeedbackItem {
  id: string;
  runId: string;
  rating: number | null;
  whatWorked: string;
  whatToChange: string;
  createdAt: string;
  by: RoleplayLabPerson | null;
}

/**
 * A comment on words selected in a run's conversation: from `startOffset` in
 * line `startSeq` to `endOffset` (not included) in line `endSeq`.
 */
export interface RoleplayLabCommentItem {
  id: string;
  runId: string;
  startSeq: number;
  startOffset: number;
  endSeq: number;
  endOffset: number;
  /** The selected words. */
  quote: string;
  speaker: RoleplayLabCommentSpeaker;
  body: string;
  createdAt: string;
  by: RoleplayLabPerson | null;
}

export interface RoleplayLabRunDetail extends RoleplayLabRunSummary {
  transcript: RoleplayLabTranscriptLine[];
  activity: RoleplayLabActivityEntry[];
  report: Record<string, unknown> | null;
  trimmed: Record<string, number> | null;
  feedback: RoleplayLabFeedbackItem[];
  /** In transcript order. */
  comments: RoleplayLabCommentItem[];
}

export interface RoleplayLabRunPage {
  runs: RoleplayLabRunSummary[];
  /** Pass as `before` for the next page; null when there is none. */
  nextBefore: number | null;
}

export interface RoleplayLabAgentKeyRow {
  id: string;
  label: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  /** Whose key it is; a key stops working when its owner loses the Lab toggle. */
  owner: RoleplayLabPerson | null;
}
