/**
 * The interview on the saved copilot (book plan P5). Shapes mirror ally-be
 * `src/assistant-copilot/util/interview-state.util.ts`; the essentials list itself lives only in
 * ally-be `config/interview.config.ts`, and arrives here with its labels.
 */

export type InterviewStageId = "essentials" | "deeper";
export type InterviewMode = "scratch" | "template";
export type InterviewUnlockReason = "essentials" | "template" | "ai_unavailable" | "credits";

export interface InterviewTopicView {
  id: string;
  label: string;
  stage: InterviewStageId;
  done: boolean;
  later: boolean;
  skipped: boolean;
  /** RX1 C8a: its answer is on a change card waiting for the author. */
  proposed?: boolean;
}

export interface InterviewNext {
  id: string;
  label: string;
  stage: InterviewStageId;
  ask: string;
  answerStyle: "typed" | "options";
  dontKnow: "later" | "suggest" | "todo";
  position: number;
  total: number;
  revisit: boolean;
  current: unknown;
  hasDefault: boolean;
}

export interface InterviewState {
  started: boolean;
  mode: InterviewMode | null;
  stage: InterviewStageId | "done";
  stageLabel: string;
  essentials: InterviewTopicView[];
  essentialsDone: number;
  essentialsTotal: number;
  deeper: InterviewTopicView[];
  templateQuestions: InterviewTopicView[];
  next: InterviewNext | null;
  limitReached: boolean;
  unlocked: boolean;
  unlockReason: InterviewUnlockReason | null;
  emergency: boolean;
  todo: { id: string; label: string }[];
  filled: { id: string; label: string }[];
  canFinish: boolean;
  finished: boolean;
  asked: Record<InterviewStageId, number>;
  limits: Record<InterviewStageId, number>;
  /** RX1 C8a: every open topic is on a change card waiting for the author. */
  waitingOnCard?: boolean;
  /** RX1 C8d: documents still being read; they never hold up the interview. */
  sourcesReading?: number;
}

export interface InterviewResponse {
  /** The copilot is switched on (its kill switch and validated-turns key). */
  enabled: boolean;
  state: InterviewState | null;
  stages?: Record<InterviewStageId, string>;
}

/** Steps an interview turn carries, applied by the server before the model runs. */
export interface InterviewTurnInput {
  skip?: string;
  revisit?: string;
  resume?: boolean;
}

/** B10: the newest source, how much is ready, and questions it can already answer. */
export interface FirstWinView {
  source: { id: string; title: string; status: string } | null;
  progress: { ready: number; total: number } | null;
  questions: { question: string; passageId: string | null }[];
}

export interface CopilotPassage {
  id: string;
  sourceId: string;
  sourceTitle: string;
  section: string | null;
  text: string;
}
