/**
 * One shape for "what is still missing before this can move on" (roadmap flow fixes, US-02/US-07).
 *
 * Two subjects use it (US-02): a draft (`roadmap-draft.util` → the checks panel, Submit, the
 * phone bar, My drafts) and a plan (`plan-panel.util#planReadinessView` → the plan panel, the
 * PRD tab's verdict, the Design tab's "PRD ready", and the Plan is ready dialog via
 * close-readiness). Each surface reads ONE server-built answer instead of working it out.
 * Pure: no I/O, no framework.
 *
 * Nothing here knows what is being checked. A subject builds its `ReadinessItem`s, names who can
 * fix each missing one and where, and hands them to `buildReadiness`.
 */

/**
 * Who can put an unmet item right. A draft names `author`/`idea_agent`/`owner`/`builder`/`system`;
 * a plan names `agent` (the plan agent, through the conversation) or `planner` (whoever works the
 * plan: an Owner, the interview's holder, or the assigned builder), values the deployed bundle
 * already reads on the plan panel.
 */
export type ReadinessWho =
  | 'author'
  | 'idea_agent'
  | 'owner'
  | 'builder'
  | 'system'
  | 'agent'
  | 'planner';

/**
 * Where in the UI the fix lives. Free-form ids the client maps to a place on the page
 * (`text`, `checks`, `goal`, `size`, `quality` for a draft); an unknown id means "no link".
 */
export type ReadinessWhere = string;

export interface ReadinessItem {
  id: string;
  label: string;
  met: boolean;
  /** Who fixes it when it is not met. */
  who: ReadinessWho;
  where: ReadinessWhere | null;
  /** One plain sentence on what to do about it; null when met. */
  fix: string | null;
}

export interface ReadinessBlocker {
  code: string;
  message: string;
  who: ReadinessWho;
  where: ReadinessWhere | null;
}

export interface Readiness {
  subject: 'draft' | 'plan';
  /** Nothing is missing: the action it gates can go ahead. */
  ready: boolean;
  metCount: number;
  total: number;
  items: ReadinessItem[];
  /** The first thing in the way, or null when ready. */
  blocker: ReadinessBlocker | null;
  /** A sentence fit for a button's reason, a phone bar or a list row. Never a count in code-speak. */
  summary: string;
}

/** What a list row needs, so a long list does not carry every item. */
export type ReadinessSummary = Pick<
  Readiness,
  'ready' | 'metCount' | 'total' | 'summary'
> & { blockerCode: string | null };

export function readinessSummary(readiness: Readiness): ReadinessSummary {
  return {
    ready: readiness.ready,
    metCount: readiness.metCount,
    total: readiness.total,
    summary: readiness.summary,
    blockerCode: readiness.blocker?.code ?? null,
  };
}

/**
 * Assemble a readiness from its items. The blocker is the first unmet item (the caller orders the
 * items by what must be fixed first) unless the caller names a more specific one. `readySummary`
 * is what the sentence says when nothing is missing.
 */
export function buildReadiness(input: {
  subject: Readiness['subject'];
  items: ReadinessItem[];
  readySummary: string;
  /** Overrides the blocker and the sentence when the subject knows better than "first unmet". */
  blocker?: ReadinessBlocker | null;
}): Readiness {
  const unmet = input.items.filter((i) => !i.met);
  const first = unmet[0];
  const blocker: ReadinessBlocker | null = input.blocker
    ? input.blocker
    : first
      ? {
          code: first.id,
          message: first.fix ?? first.label,
          who: first.who,
          where: first.where,
        }
      : null;
  const ready = unmet.length === 0 && !input.blocker;
  return {
    subject: input.subject,
    ready,
    metCount: input.items.length - unmet.length,
    total: input.items.length,
    items: input.items,
    blocker,
    summary: ready ? input.readySummary : (blocker?.message ?? ''),
  };
}
