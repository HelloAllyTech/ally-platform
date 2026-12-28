import type { WaitingFor } from '../generator/ask.constants';
import { readStop } from '../generator/ask.rules';
import type { NoteRow } from './notes.store';

/**
 * What happened to a note (12-24, owner): the steps the system took on it, oldest first, and where
 * it stands now. Pure: the store reads the rows, this decides the story, and the admin writes the
 * words. Only changes are steps: a run that looked again and found the same adds none.
 */

/** One topic of one Hub agent run that held the note. */
export interface NoteTopicRow {
  noteId: string;
  runId: string;
  themeKey: string;
  title: string;
  outcome: 'evidence' | 'bug' | 'proposed' | 'other';
  needNotes: number;
  needSignals: number;
  /** 12-25: why that run left the topic out, for our logs: `leftOutWhy` sorts it. */
  reason?: string | null;
  at: Date;
  /** The other people's notes in the same topic of that run, oldest first (never a withdrawn one). */
  others: SimilarNote[];
}

export interface SimilarNote {
  id: string;
  authorName: string | null;
  body: string;
  createdAt: Date | string;
}

/** A Hub agent draft that uses the note, with its decision and its Opportunity. */
export interface NoteDraftRow {
  noteId: string;
  draftId: string;
  title: string;
  state: string;
  /** Why the checks refused it, for our logs: `writeUpProblem` turns it into a kind people read. */
  dropReason?: string | null;
  /** 12-25: what it waits for a person to say, or waited for. */
  waiting?: WaitingFor | null;
  /** 12-25: the answer that ended it, and the Roadmap item it is the same as. */
  stopAnswer?: { name: string | null; text: string } | null;
  sameAsTitle?: string | null;
  createdAt: Date;
  updatedAt: Date;
  withOwnerAt: Date | null;
  sources: number;
  /** A shortlisted idea's answer (👎), by a person. */
  reactedAt: Date | null;
  reactedByName: string | null;
  reactionNote: string | null;
  decidedAt: Date | null;
  decidedByName: string | null;
  feedback: string | null;
  code: string | null;
  leaderName: string | null;
  stageOverride: string | null;
  stageOverrideAt: Date | null;
  releasedAt: Date | null;
  notPursuingAt: Date | null;
  archivedAt: Date | null;
}

/** 12-25: the question whether the note is a bug, and its answer. */
export interface NoteBugRow {
  noteId: string;
  status: 'open' | 'reported' | 'not_bug';
  /** Who it waits on; null: the product owners. */
  askedUserId: number | null;
  askedName: string | null;
  answeredAt: Date | null;
  answeredByName: string | null;
  reportId: string | null;
  reportCode: string | null;
}

/** 12-28: a product owner moved the note's idea to the Roadmap, and how far it has got. */
export type NoteMoveRow = { noteId: string } & Pick<
  NoteDraftRow,
  | 'leaderName'
  | 'stageOverride'
  | 'stageOverrideAt'
  | 'releasedAt'
  | 'notPursuingAt'
  | 'archivedAt'
> & { at: Date; byName: string | null; code: string };

export type NoteStep =
  | { kind: 'posted'; at: Date }
  | { kind: 'read'; at: Date }
  | { kind: 'grouped'; at: Date; topic: string; others: SimilarNote[] }
  | {
      kind: 'not_enough';
      at: Date;
      needNotes: number;
      needSignals: number;
    }
  | { kind: 'bug'; at: Date }
  | {
      kind: 'bug_reported';
      at: Date;
      by: string | null;
      reportId: string | null;
      code: string | null;
    }
  | { kind: 'not_a_bug'; at: Date; by: string | null }
  /** Looked at, and not proposed. */
  | { kind: 'passed'; at: Date }
  /** 12-25: written up, but refused by the checks. The kind only: never the raw reason. */
  | { kind: 'not_written'; at: Date; why: WriteUpProblem }
  /** 12-25: read, and left out for a reason more notes wouldn't change by themselves. */
  | { kind: 'left_out'; at: Date; why: WriteUpProblem }
  | { kind: 'shortlisted'; at: Date; title: string }
  /** 12-25: a person is asked what is missing, before the idea is written up or dropped. */
  | { kind: 'asked'; at: Date; missing: string }
  /** 12-25: nobody could say, so the idea was set aside. */
  | { kind: 'no_answer'; at: Date; missing: string }
  /** 12-25: what someone answered ended the idea. `words`: as `declined`'s reason. */
  | {
      kind: 'not_a_problem';
      at: Date;
      by: string | null;
      words: string | null;
    }
  | {
      kind: 'same_as';
      at: Date;
      by: string | null;
      code: string;
      title: string | null;
    }
  | {
      kind: 'proposed';
      at: Date;
      title: string;
      /** Only for someone who may open it. */
      draftId: string | null;
      sources: number;
    }
  | {
      kind: 'declined';
      at: Date;
      by: string | null;
      /** Null for anyone but the note's author and the product owners. */
      reason: string | null;
    }
  | {
      kind: 'accepted';
      at: Date;
      by: string | null;
      title: string;
      code: string | null;
    }
  /** 12-28: moved to the Roadmap by a product owner, without a proposal. */
  | { kind: 'moved'; at: Date; by: string | null; code: string }
  | { kind: 'building'; at: Date; leader: string | null }
  | { kind: 'released'; at: Date }
  | { kind: 'stopped'; at: Date };

/** Where the note stands, for its label on Home and on its page. */
export const NOTE_STATUSES = [
  'unread',
  'read',
  'watching',
  'bug',
  'bug_reported',
  'shortlisted',
  'with_owner',
  'declined',
  'roadmap',
  'building',
  'released',
] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];

/** How far each status got: a note used twice shows the one that went furthest. */
const RANK: Record<NoteStatus, number> = {
  unread: 0,
  read: 1,
  bug: 2,
  watching: 3,
  bug_reported: 4,
  declined: 5,
  shortlisted: 6,
  with_owner: 7,
  roadmap: 8,
  building: 9,
  released: 10,
};

export interface NoteJourney {
  status: NoteStatus;
  steps: NoteStep[];
}

export interface JourneyViewer {
  /** The note's author, or a product owner: may read why it was turned down. */
  seesReason: boolean;
  /** A product owner: may open the draft. */
  opensDraft: boolean;
}

/** Why a write-up never reached a product owner, in the kinds a note's page has words for. */
export const WRITE_UP_PROBLEMS = [
  'unsourced',
  'already_there',
  'turned_down',
  'too_little',
  'not_good',
  'off_strategy',
  'shipped',
  'not_doing',
  'strategy_question',
  'unfinished',
] as const;
export type WriteUpProblem = (typeof WRITE_UP_PROBLEMS)[number];

/** ally-ai's and the gate's drop reasons, sorted. One it doesn't know is only "unfinished". */
export function writeUpProblem(reason: string | null): WriteUpProblem {
  // After it, the agent's own words on why nobody was asked (12-25).
  const r = (reason ?? '').toLowerCase().split('; nobody was asked:')[0];
  // The reviewer names the checks that failed before its own words: read only those names.
  const failed = /^reviewer said no to ([a-z_, ]+)/.exec(r)?.[1];
  if (failed) {
    if (failed.includes('not_duplicate')) return 'already_there';
    if (failed.includes('supported')) return 'unsourced';
    return 'off_strategy';
  }
  if (/^already (shipped|released)/.test(r)) return 'shipped';
  if (/non-goal/.test(r)) return 'not_doing';
  if (/strategy question/.test(r)) return 'strategy_question';
  if (/^like rejected|rejected this theme|which was rejected/.test(r))
    return 'turned_down';
  if (
    /^already (proposed|drafted)|^an? duplicate of|^duplicate of|repeats an opp/.test(
      r,
    )
  )
    return 'already_there';
  if (/^not a good opportunity/.test(r)) return 'not_good';
  if (/^below the evidence bar/.test(r)) return 'too_little';
  if (/claim/.test(r)) return 'unsourced';
  if (/strategy goal/.test(r)) return 'off_strategy';
  return 'unfinished';
}

/**
 * Why a run left a note's topic out, when the page can say more than "needs more evidence"; null
 * when that is the reason, or the reason isn't one we have words for.
 */
function leftOutWhy(t: NoteTopicRow): WriteUpProblem | null {
  if (!t.reason || t.outcome === 'bug' || t.outcome === 'proposed') return null;
  const why = writeUpProblem(t.reason);
  return why === 'too_little' || why === 'unfinished' ? null : why;
}

/** Left out for good unless someone changes their mind: "Watching for more" would be untrue. */
const SETTLED: ReadonlySet<WriteUpProblem> = new Set([
  'already_there',
  'turned_down',
  'shipped',
  'not_doing',
  'strategy_question',
]);

/**
 * Each kind of refused write-up once, when it last happened. One refused because the idea was there
 * already says nothing new on a note whose proposal is on the page.
 */
function refusedSteps(drafts: NoteDraftRow[], proposed: boolean): NoteStep[] {
  const last = new Map<WriteUpProblem, Date>();
  const asked: NoteStep[] = [];
  for (const d of drafts) {
    if (d.state !== 'dropped') continue;
    // Someone was asked first: the page says so, whatever the answer led to.
    if (d.waiting)
      asked.push({
        kind: 'asked',
        at: new Date(d.waiting.since),
        missing: d.waiting.missing,
      });
    const why = writeUpProblem(d.dropReason ?? null);
    if (why === 'already_there' && proposed) continue;
    const at = last.get(why);
    if (!at || +d.updatedAt > +at) last.set(why, d.updatedAt);
  }
  return [
    ...asked,
    ...[...last].map(
      ([why, at]): NoteStep => ({ kind: 'not_written', at, why }),
    ),
  ];
}

/** 12-25: set aside after a person was asked: nobody knew, or their answer ended it. */
const setAside = (d: NoteDraftRow): boolean =>
  d.state === 'lapsed' && (!!d.waiting || !!readStop(d.dropReason));

/** Never a proposal on the page: a card a newer one replaced, and a draft the checks refused. */
const hidden = (d: NoteDraftRow): boolean =>
  d.state === 'dropped' || (d.state === 'lapsed' && !setAside(d));

/** One draft's steps, and where it got to. */
function draftSteps(
  d: NoteDraftRow,
  viewer: JourneyViewer,
): { status: NoteStatus; steps: NoteStep[] } {
  const reason = (text: string | null) =>
    viewer.seesReason ? text?.trim() || null : null;
  // Candidates are the agent's own list: no product owner has been asked for a decision yet.
  if (
    ['candidate', 'later', 'declined', 'waiting', 'lapsed'].includes(d.state)
  ) {
    const steps: NoteStep[] = [
      { kind: 'shortlisted', at: d.createdAt, title: d.title },
    ];
    if (d.waiting)
      steps.push({
        kind: 'asked',
        at: new Date(d.waiting.since),
        missing: d.waiting.missing,
      });
    if (d.state === 'lapsed') {
      const at = d.updatedAt;
      const stop = readStop(d.dropReason);
      const by = d.stopAnswer?.name ?? null;
      if (stop?.kind === 'same_as' && stop.opportunityCode)
        steps.push({
          kind: 'same_as',
          at,
          by,
          code: stop.opportunityCode,
          title: d.sameAsTitle ?? null,
        });
      else if (stop)
        steps.push({
          kind: 'not_a_problem',
          at,
          by,
          words: reason(d.stopAnswer?.text ?? null),
        });
      else if (d.waiting)
        steps.push({ kind: 'no_answer', at, missing: d.waiting.missing });
      return { status: stop ? 'read' : 'watching', steps };
    }
    if (d.state !== 'declined') return { status: 'shortlisted', steps };
    steps.push({
      kind: 'declined',
      at: d.reactedAt ?? d.updatedAt,
      by: d.reactedByName,
      reason: reason(d.reactionNote),
    });
    return { status: 'declined', steps };
  }
  const steps: NoteStep[] = [
    {
      kind: 'proposed',
      at: d.withOwnerAt ?? d.createdAt,
      title: d.title,
      draftId: viewer.opensDraft ? d.draftId : null,
      sources: d.sources,
    },
  ];
  if (d.state === 'rejected') {
    steps.push({
      kind: 'declined',
      at: d.decidedAt ?? d.updatedAt,
      by: d.decidedByName,
      reason: reason(d.feedback),
    });
    return { status: 'declined', steps };
  }
  if (d.state !== 'accepted') return { status: 'with_owner', steps };
  steps.push({
    kind: 'accepted',
    at: d.decidedAt ?? d.updatedAt,
    by: d.decidedByName,
    title: d.title,
    code: d.code,
  });
  return stageSteps(d, steps);
}

/** What happened to it on the Roadmap since, added to `steps`. */
function stageSteps(
  d: Omit<NoteMoveRow, 'noteId' | 'at' | 'byName' | 'code'>,
  steps: NoteStep[],
): { status: NoteStatus; steps: NoteStep[] } {
  let status: NoteStatus = 'roadmap';
  if (d.stageOverride === 'building' && d.stageOverrideAt) {
    steps.push({
      kind: 'building',
      at: d.stageOverrideAt,
      leader: d.leaderName,
    });
    status = 'building';
  }
  if (d.releasedAt) {
    steps.push({ kind: 'released', at: d.releasedAt });
    status = 'released';
  }
  // The same order as the Roadmap's own stage: put aside wins over anything before it.
  const stopped = d.archivedAt ?? d.notPursuingAt;
  if (stopped) {
    steps.push({ kind: 'stopped', at: stopped });
    status = 'declined';
  }
  return { status, steps };
}

/** The topics' steps: a line only when the topic, its notes or what is missing changed. */
function topicSteps(topics: NoteTopicRow[]): {
  status: NoteStatus | null;
  steps: NoteStep[];
} {
  const steps: NoteStep[] = [];
  let status: NoteStatus | null = null;
  const seen = new Map<string, { group: string; outcome: string }>();
  for (const t of topics) {
    const last = seen.get(t.themeKey);
    const group = t.others
      .map((o) => o.id)
      .sort()
      .join();
    const why = leftOutWhy(t);
    const outcome = why ?? `${t.outcome}:${t.needNotes}:${t.needSignals}`;
    if (last?.group !== group)
      steps.push({
        kind: 'grouped',
        at: t.at,
        topic: t.title,
        others: t.others,
      });
    if (last?.outcome !== outcome) {
      if (why) steps.push({ kind: 'left_out', at: t.at, why });
      else if (t.outcome === 'evidence')
        steps.push({
          kind: 'not_enough',
          at: t.at,
          needNotes: t.needNotes,
          needSignals: t.needSignals,
        });
      else if (t.outcome === 'bug') steps.push({ kind: 'bug', at: t.at });
      else if (t.outcome === 'other') steps.push({ kind: 'passed', at: t.at });
    }
    seen.set(t.themeKey, { group, outcome });
  }
  // Where it stands is what the latest run made of it.
  const latest = topics[topics.length - 1];
  for (const t of topics.filter((x) => x.runId === latest?.runId)) {
    const why = leftOutWhy(t);
    const next: NoteStatus =
      t.outcome === 'bug'
        ? 'bug'
        : why && SETTLED.has(why)
          ? 'read'
          : 'watching';
    if (!status || RANK[next] > RANK[status]) status = next;
  }
  return { status, steps };
}

/**
 * The whole story. Once a note is in a proposal, later runs' groupings are left out: the proposal
 * is what the reader follows from there. After an idea was set aside they count again.
 */
export function noteJourney(
  note: Pick<NoteRow, 'createdAt' | 'readByAgentAt'>,
  topics: NoteTopicRow[],
  drafts: NoteDraftRow[],
  viewer: JourneyViewer,
  bug: NoteBugRow | null = null,
  move: NoteMoveRow | null = null,
): NoteJourney {
  const shown = drafts
    .filter((d) => !hidden(d))
    .sort((a, b) => +a.createdAt - +b.createdAt);
  const live = shown.filter((d) => !setAside(d));
  const ended = shown.filter(setAside);
  const before = topics
    .filter(
      (t) =>
        (!live.length || +t.at <= +live[0].createdAt) &&
        !ended.some((d) => +t.at > +d.createdAt && +t.at < +d.updatedAt),
    )
    .sort((a, b) => +a.at - +b.at);
  const grouped = topicSteps(before);
  const parts = live.map((d) => draftSteps(d, viewer));
  const over = ended.map((d) => ({
    ...draftSteps(d, viewer),
    at: d.updatedAt,
  }));

  const moved = move
    ? stageSteps(move, [
        { kind: 'moved', at: move.at, by: move.byName, code: move.code },
      ])
    : null;

  const steps: NoteStep[] = [{ kind: 'posted', at: note.createdAt }];
  if (note.readByAgentAt) steps.push({ kind: 'read', at: note.readByAgentAt });
  const answered: NoteStep[] =
    !bug?.answeredAt || bug.status === 'open'
      ? []
      : bug.status === 'reported'
        ? [
            {
              kind: 'bug_reported',
              at: bug.answeredAt,
              by: bug.answeredByName,
              reportId: bug.reportId,
              code: bug.reportCode,
            },
          ]
        : [{ kind: 'not_a_bug', at: bug.answeredAt, by: bug.answeredByName }];
  // A stable sort: steps at one moment (grouped, then what is missing) keep their order.
  steps.push(
    ...[
      ...grouped.steps,
      ...[...over, ...parts].flatMap((p) => p.steps),
      ...(moved?.steps ?? []),
      ...refusedSteps(drafts, live.length > 0),
      ...answered,
    ].sort((a, b) => +a.at - +b.at),
  );

  let status: NoteStatus = note.readByAgentAt ? 'read' : 'unread';
  if (!parts.length && grouped.status) status = grouped.status;
  const last = over.sort((a, b) => +b.at - +a.at)[0];
  // Unless a later run looked at it again.
  if (!parts.length && last && !before.some((t) => +t.at >= +last.at))
    status = last.status;
  if (!parts.length && bug?.status === 'reported') status = 'bug_reported';
  // Said not to be a bug since it was held as one: back with the others.
  if (status === 'bug' && bug?.status === 'not_bug') status = 'watching';
  for (const p of parts) if (RANK[p.status] > RANK[status]) status = p.status;
  if (moved) status = moved.status;
  return { status, steps };
}
