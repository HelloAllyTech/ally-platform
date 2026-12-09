import { Injectable } from '@nestjs/common';
import type { ProductHubEvidenceRule } from '../constants/product-hub.constants';
import type { ModelVerdict } from '../old-roadmap/old-roadmap.rules';
import type { EvidenceKind } from './pieces.constants';

/**
 * The grading judge's seat (chunk 05). The judge itself is the shared critic from the Strategy
 * Agent's LangGraph port (docs/strategy-agent/port-langgraph.md §3, port chunk 16), which is not
 * on master yet. Until it is, `PIECE_GRADING_JUDGE` is bound to `UnavailableGradingJudge`, no
 * route calls `PieceStateService.applyJudgeGrades`, and the Hub makes no model call here.
 *
 * The judge only grades whether a quote from a source supports a criterion. Code checks every
 * quote against the source it names, applies the evidence rule and decides the lock (HP3).
 */

/** Something the judge may quote: a person's answer or a checkable source, with its full text. */
export interface JudgeSource {
  /** Stable within one call: what a verdict's quote names. */
  id: string;
  kind: EvidenceKind;
  /** Where it came from, in plain words. */
  label: string;
  text: string;
  /** What the evidence row records as its source: a reference, or a linked Hub note. */
  sourceRef?: string | null;
  linkedIdeaId?: string | null;
  /**
   * Chunk 07: who gave this answer, when it isn't the idea's owner (a card passed to them). The
   * evidence it meets then counts only where Settings says that person may answer the check
   * (CHUNK-05-NOTES item 4); otherwise it is kept, with `counts = false`.
   */
  answeredByUserId?: number | null;
}

export interface PieceGradingInput {
  ideaId: string;
  piece: { key: string; name: string };
  /** The pinned version's criteria: the rubric the critic is given. */
  criteria: {
    key: string;
    label: string;
    check: string;
    evidenceRule: ProductHubEvidenceRule;
  }[];
  sources: JudgeSource[];
}

/** The critic's answer, in chunk 03's shape: `{ criterion, verdict, evidence[{source, quote}], reason }`. */
export interface PieceGradingResult {
  verdicts: ModelVerdict[];
  /** The model that graded, for the evidence row. */
  model: string;
}

export interface PieceGradingJudge {
  grade(input: PieceGradingInput): Promise<PieceGradingResult>;
}

export const PIECE_GRADING_JUDGE = Symbol('PIECE_GRADING_JUDGE');

export const JUDGE_UNAVAILABLE =
  'The grading judge comes with the shared critic (Strategy port chunk 16). Until then, evidence comes from people and code checks.';

/** Bound until port chunk 16 lands: refuses, so nothing can reach a model by accident. */
@Injectable()
export class UnavailableGradingJudge implements PieceGradingJudge {
  async grade(): Promise<PieceGradingResult> {
    throw new Error(JUDGE_UNAVAILABLE);
  }
}
