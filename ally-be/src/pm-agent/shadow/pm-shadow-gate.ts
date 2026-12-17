import { PmCardCategory, PmCardKind, PmLane } from '../enum/pm-agent.enum';
import { dedupeBatch, dedupeGate, deterministicGate } from '../gate/pm-gate';
import { checkCandidate } from '../lane/pm-candidate';
import {
  PmCandidate,
  PmDedupeItem,
  PmEvidenceRef,
} from '../pipeline/pm-pipeline.types';

/**
 * The shadow's gate: the TypeScript pipeline's own code, called through the gateway so the
 * port and the TS run check candidates with exactly the same rules (CONTEXT rule 3: rules are
 * checked in code). Nothing here is new logic: `checkShadowCandidates` is the lane runner's
 * validation (PmLaneRunner → checkCandidate) and `gateShadowCandidates` is the pipeline's
 * `layer12` (dedupeBatch, deterministicGate, question suppression, dedupeGate).
 */

export interface ShadowCheckResult {
  /** One entry per submitted candidate, in order. */
  results: { candidate?: PmCandidate; errors: string[] }[];
}

export function checkShadowCandidates(input: {
  lane: PmLane;
  raw: unknown[];
  maxCandidates: number;
  evidenceIds: ReadonlySet<string>;
  forced?: { category?: PmCardCategory; revisedFromCardId?: string | null };
}): ShadowCheckResult {
  return {
    results: input.raw
      .slice(0, input.maxCandidates)
      .map((item) =>
        checkCandidate(item, input.lane, input.evidenceIds, input.forced),
      ),
  };
}

export interface ShadowGateResult {
  /** Indexes (into the submitted list) that passed, in input order. */
  passed: number[];
  failed: { index: number; title: string; reasons: string[] }[];
}

/**
 * The pipeline's layer12 over one batch. The corpus is the TS store's own `dedupeCorpus`, less
 * what the shadowed TS run itself created (otherwise every finding the two engines share would
 * read as a duplicate of the TS run's own card).
 */
export async function gateShadowCandidates(input: {
  candidates: PmCandidate[];
  runEvidence: ReadonlyMap<string, PmEvidenceRef>;
  tenantNames: string[];
  productGoals: string[];
  corpus: PmDedupeItem[];
  isQuestionSuppressed: (key: string) => Promise<boolean>;
}): Promise<ShadowGateResult> {
  const indexOf = new Map(input.candidates.map((c, i) => [c, i]));
  const batch = dedupeBatch(input.candidates);
  const failed: ShadowGateResult['failed'] = batch.dropped.map((c) => ({
    index: indexOf.get(c)!,
    title: String(c.payload?.title ?? '').slice(0, 120),
    reasons: ['duplicate: same idea as another candidate in this run'],
  }));
  const passed: number[] = [];
  for (const candidate of batch.kept) {
    const one = deterministicGate(
      candidate,
      input.runEvidence,
      input.tenantNames,
      input.productGoals,
    );
    let reasons = one.reasons;
    if (
      one.pass &&
      candidate.kind === PmCardKind.QUESTION &&
      candidate.questionKey &&
      (await input.isQuestionSuppressed(candidate.questionKey))
    ) {
      reasons = ['question: skipped in the last 14 days'];
    }
    if (!reasons.length) {
      reasons = dedupeGate(candidate, input.corpus, input.runEvidence).reasons;
    }
    const index = indexOf.get(candidate)!;
    if (reasons.length) {
      failed.push({
        index,
        title: String(candidate.payload?.title ?? '').slice(0, 120),
        reasons: reasons.slice(0, 8),
      });
    } else passed.push(index);
  }
  failed.sort((a, b) => a.index - b.index);
  return { passed, failed };
}

/** The dedupe corpus without the shadowed run's own cards and the Roadmap entries they filed. */
export function corpusWithoutRun(
  corpus: PmDedupeItem[],
  runCardIds: ReadonlySet<string>,
  runOpportunityIds: ReadonlySet<string>,
): PmDedupeItem[] {
  return corpus.filter(
    (item) =>
      !(item.type === 'card' && runCardIds.has(item.id)) &&
      !(item.type === 'opportunity' && runOpportunityIds.has(item.id)),
  );
}

/** The roadmap digest without the lines of the shadowed run's own filings (`OPP-12 [...] …`). */
export function digestWithoutCodes(
  digest: string,
  codes: ReadonlySet<string>,
): string {
  if (!codes.size) return digest;
  return digest
    .split('\n')
    .filter((line) => !codes.has(line.split(' ', 1)[0]))
    .join('\n');
}
