import { rankCandidates } from '../engine/strategy-ranker';
import { cleanChanges, cleanQuestionDraft } from '../engine/strategy-schemas';
import { StrategyQuestionOrigin } from '../enum/strategy-agent.enum';
import type { StrategyQuestionDraft } from '../type/strategy-agent.type';
import type { StrategyEvidenceService } from './strategy-evidence.service';
import type { StrategyFeedService } from './strategy-feed.service';
import type {
  ApplyResult,
  StrategyModelService,
} from './strategy-model.service';

/**
 * The fast pass's three writes, shared by both engines so they cannot drift (port chunk 15): the
 * in-process fast pass (StrategyPassesService.fastPass) calls them directly, and the agent
 * gateway's `apply_answer_changes`, `supersede_questions` and `add_followups` call them for a
 * run on the `ai` engine.
 */

/**
 * The interpreter's changes, applied with the owner's authority of this batch of answers. A change
 * citing answers keeps only the batch's; one citing none cites the whole batch.
 */
export async function applyAnswerChanges(
  model: StrategyModelService,
  raw: unknown,
  batchIds: string[],
  recheckDays: number,
): Promise<ApplyResult> {
  const changes = cleanChanges(raw).map((c) => ({
    ...c,
    addSources: {
      ...c.addSources,
      answerIds: c.addSources?.answerIds?.length
        ? c.addSources.answerIds.filter((id) => batchIds.includes(id))
        : batchIds,
    },
  }));
  return model.applyChanges(changes, 'owner', { recheckDays });
}

/** Retire the cards an answer made pointless: only cards the interpreter was shown, at most 10. */
export async function supersedeStale(
  feed: StrategyFeedService,
  raw: unknown,
  shownIds: Set<string>,
): Promise<number> {
  const stale = (Array.isArray(raw) ? raw : [])
    .map((s: any) => ({
      id: String(s?.questionId ?? ''),
      reason: String(s?.reason ?? ''),
    }))
    .filter((s: { id: string }) => shownIds.has(s.id));
  let retired = 0;
  for (const s of stale.slice(0, 10)) {
    retired += await feed.supersede(
      [s.id],
      s.reason || 'An answer changed its premise.',
    );
  }
  return retired;
}

/** Up to two drafts to the bench (never the live feed: rule 7), cleaned and ranked. */
export async function benchDrafts(
  deps: {
    model: StrategyModelService;
    evidence: StrategyEvidenceService;
    feed: StrategyFeedService;
  },
  raw: unknown,
  fallbackOrigin: StrategyQuestionOrigin,
  runId: string,
): Promise<number> {
  if (!Array.isArray(raw) || !raw.length) return 0;
  const snapshot = await deps.model.snapshot();
  const evidence = await deps.evidence.recent(200);
  const known = {
    sectionKeys: new Set(snapshot.sections.map((s) => s.key)),
    evidenceIds: new Set(evidence.map((e) => e.id)),
  };
  const drafts = raw
    .slice(0, 2)
    .map((d) => cleanQuestionDraft(d, known))
    .filter(Boolean)
    .map((d) => ({
      ...d!,
      origin:
        d!.origin.kind === StrategyQuestionOrigin.UNKNOWN
          ? { kind: fallbackOrigin }
          : d!.origin,
    })) as StrategyQuestionDraft[];
  const ranked = rankCandidates(drafts, {
    existingTexts: await deps.feed.knownTexts(),
  });
  const saved = await deps.feed.addToBench(ranked, runId);
  return Array.isArray(saved) ? saved.length : 0;
}
