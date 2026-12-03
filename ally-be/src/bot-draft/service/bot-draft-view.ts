import { BotDraftEntity } from '../entity/bot-draft.entity';
import { safetyView } from '../home/own-rules';
import { packFor } from '../safety-pack/safety-packs';
import { SafetyPackId } from '../enum/bot-draft.enum';
import type { DraftEvent } from '../type/bot-draft.type';
import { conversation, designCards } from './bot-draft-session.service';

/** Changes listed for undo: the latest first. */
const CHANGES_SHOWN = 30;

/**
 * A draft as the dashboard reads it: everything the canvas and the chat need to redraw, and
 * nothing it doesn't (the crawl's queue, the full event log with inverse patches).
 */
export function draftView(draft: BotDraftEntity) {
  const pack = packFor(draft.draftConfig.safetyPackId);
  const state = conversation(draft);
  const crawl = draft.crawl ?? {
    status: 'idle',
    queue: [],
    seen: [],
    pages: [],
    findings: [],
  };
  const asked = [
    ...(state.gaps ?? []).map((gap) => gap.key),
    'audience',
    'languages',
    'decline',
  ];
  return {
    id: draft.id,
    status: draft.status,
    step: draft.step,
    version: draft.version,
    chatbotId: draft.chatbotId ?? null,
    source: {
      website: draft.source?.website ?? null,
      description: draft.source?.description ?? null,
      interview: draft.source?.interview === true,
    },
    crawl: {
      status: crawl.status,
      domain: crawl.domain ?? null,
      startedAt: crawl.startedAt ?? null,
      finishedAt: crawl.finishedAt ?? null,
      pagesRead: crawl.pages.filter((p) => p.status === 'read').length,
      pages: crawl.pages
        .filter((p) => p.status === 'read')
        .map((p) => ({ url: p.url, title: p.title })),
      // "We couldn't read these pages" (Q3-fast Part 3): an error status, or an error, block or
      // captcha page served as a 200. Nothing from them was kept.
      notRead: crawl.pages
        .filter((p) => p.status === 'failed' && p.reason)
        .slice(0, 20)
        .map((p) => ({ url: p.url, title: p.title })),
      findings: crawl.findings ?? [],
      brand: crawl.brand ?? null,
      problem: crawl.problem ?? null,
      // Stage 6: reading the facts paused at $0; resumes on a grant.
      pausedOutOfCredits: crawl.pausedOutOfCredits ?? null,
      // Why it paused (the builder's text differs: no "contact Ally" for a stopped feed).
      pausedReason: crawl.pausedOutOfCredits
        ? (crawl.pausedReason ?? 'out_of_credits')
        : null,
    },
    learned: draft.learned,
    industry: draft.industry ?? null,
    safety: pack
      ? {
          id: pack.id,
          name: pack.name,
          industryLabel: pack.industryLabel,
          always: pack.always,
          never: pack.never,
          atRisk: pack.atRisk,
          // FX1 N21 (TF2): setup writes the pack to the chatbot before the draft's own column, so
          // step 6 said "follows its safety rules" without the pack's name. A pack chosen for
          // the business (anything but Standard) is on.
          on: Boolean(draft.safetyPack) || pack.id !== SafetyPackId.STANDARD,
          // "This isn't right for my business" in setup (Q4 A3): the packs to choose from, as
          // the home offers them, and the owner's last change.
          choices: safetyView(pack.id, []).choices,
          packChange: draft.draftConfig.packChange ?? null,
        }
      : null,
    conversation: {
      pending: state.pending,
      gaps: state.gaps,
      questionsLeft: state.gaps
        ? asked.filter((key) => !state.values[key]).length
        : null,
    },
    designs: designCards(draft),
    draft: draft.draftConfig,
    transcript: draft.transcript,
    changes: changes(draft.events),
  };
}

/** The owner's and the builder's changes, for undo (20a-2 shows them on the assistant too). */
export function changes(events: DraftEvent[]) {
  return events
    .filter(
      (e) => e.kind === 'patch' || e.kind === 'undo' || e.kind === 'change',
    )
    .slice(-CHANGES_SHOWN)
    .reverse()
    .map((e) => ({
      id: e.id,
      at: e.at,
      actor: e.actor,
      kind: e.kind,
      target: e.target ?? null,
      summary: e.summary,
      undone: Boolean(e.undoneBy),
    }));
}
