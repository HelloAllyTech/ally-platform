import { createHash } from 'crypto';
import type { IdeaState } from '../capture/capture.constants';
import { CAPTURE_LIMITS } from '../capture/capture.constants';
import type { EvidenceKind, EvidenceGrade } from '../pieces/pieces.constants';
import { END_PERSON_SOURCES, OldRoadmapLanding } from './old-roadmap.constants';
import type { OldRoadmapRow } from './old-roadmap.reader';
import type { ItemSource, StoredVerdict } from './old-roadmap.rules';

/**
 * The rules of the one-way copy (chunk 10a), as pure functions: what state an item lands in,
 * whether the Hub owns an imported idea now, what changed since the last copy, and what evidence
 * the copy pre-fills. The service only carries them out.
 */

export const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

/**
 * Every imported idea lands quietly (HP9, HP10): an idea or thin-and-stale work is Not started,
 * archived or declined work is Closed, built or released work is an Opportunity.
 */
export function stateFor(landing: OldRoadmapLanding): IdeaState {
  if (landing === 'closed') return 'closed';
  if (landing === 'opportunity') return 'opportunity';
  return 'not_started';
}

/**
 * Who owns an imported idea: the old item's owner, else its creator, when that is a real person.
 * The PM Agent and other agents file items with `createdBy` 0 and no owner; like every
 * agent-created idea (PRD V3-7) those go to the product owner. `null` when nobody qualifies and
 * no product owner is set: the copy then leaves the item for the next refresh.
 */
export function importOwner(
  row: Pick<OldRoadmapRow, 'ownerUserId' | 'createdBy'>,
  isUser: (userId: number) => boolean,
  productOwnerUserId: number | null,
): number | null {
  const own = row.ownerUserId ?? row.createdBy;
  if (own && own > 0 && isUser(own)) return own;
  return productOwnerUserId;
}

/**
 * The facts a refresh compares before reading any text: a different hash, or a later "last
 * touched" (an edit, a comment, its plan), means the item changed.
 */
export function factsHash(row: OldRoadmapRow, landing: OldRoadmapLanding) {
  return sha256(
    JSON.stringify([
      row.code,
      row.title,
      row.type,
      row.stage,
      row.planStage,
      row.reviewState,
      row.source,
      row.ownerUserId,
      row.createdBy,
      landing,
      // Only when set, so items nobody moved by hand keep the hash they were copied with.
      ...(row.facts.stageOverride ? [row.facts.stageOverride] : []),
    ]),
  );
}

/** What the grader would see for this item: a change here, and only here, means a re-grade. */
export function gradedHash(typeKey: string, sources: ItemSource[]) {
  return sha256(
    JSON.stringify([
      typeKey,
      sources.map((s) => [s.id, s.kind, s.pieces, s.text]),
    ]),
  );
}

export const textHash = (title: string, words: string) =>
  sha256(`${title}\n${words}`);

/** End-person text (an app user's report, a Debrief agent item) never leaves the old Roadmap. */
export const isEndPerson = (source: string | null) =>
  !!source && END_PERSON_SOURCES.includes(source);

/**
 * The idea's title and words. Staff-written items bring their description. An app user's report
 * or a Debrief item brings only a pointer to the old item: its text is end-person data, and a
 * Hub agent later researches an idea's words with a model (CONTEXT.md rule 2).
 */
export function ideaText(
  row: Pick<OldRoadmapRow, 'code' | 'title' | 'source'>,
  description: string,
): { title: string; words: string } {
  if (isEndPerson(row.source)) {
    const who =
      row.source === 'consumer' ? 'An app user’s report' : 'A Debrief item';
    return {
      title: `${who} (${row.code})`.slice(0, CAPTURE_LIMITS.TITLE_MAX),
      words: `${who} from the old Roadmap. Its text stays there: open ${row.code} on the old Roadmap to read it.`,
    };
  }
  const words = description.trim() || row.title;
  const title =
    (row.title || words.split('\n')[0] || row.code).trim() || row.code;
  return {
    title:
      title.length > CAPTURE_LIMITS.TITLE_MAX
        ? `${title.slice(0, CAPTURE_LIMITS.TITLE_MAX - 1)}…`
        : title,
    words:
      words.length > CAPTURE_LIMITS.WORDS_MAX
        ? `${words.slice(0, CAPTURE_LIMITS.WORDS_MAX - 1)}…`
        : words,
  };
}

/** What the copy knows about an idea it made, and what the Hub has done with it since. */
export interface ImportedIdea {
  landing: OldRoadmapLanding;
  /** The idea state the copy last set. */
  landedState: IdeaState;
  /** The idea's state now. */
  state: IdeaState;
  /** Someone recorded an answer or source on it in the Hub. */
  hasPersonEvidence: boolean;
  /** An interview ran or asked something on it. */
  hasInterview: boolean;
}

/**
 * Whether the Hub owns an imported idea now. Once someone started it, closed it, reopened it,
 * answered on it or an interview touched it, a refresh never changes its state, pieces or
 * evidence again (the Hub-owned answers and pieces are never touched). An imported Opportunity is
 * always the Hub's: it is built work, and the Roadmap feed, its leader and its documents live
 * there.
 */
export function hubOwns(i: ImportedIdea): boolean {
  return (
    i.landing === 'opportunity' ||
    i.state !== i.landedState ||
    i.hasPersonEvidence ||
    i.hasInterview
  );
}

/** Whether a refresh must look at an item again. */
export function changedSince(
  prev: { factsHash: string; lastTouchedAt: Date },
  now: { factsHash: string; lastTouchedAt: Date },
): boolean {
  return (
    prev.factsHash !== now.factsHash ||
    now.lastTouchedAt.getTime() > new Date(prev.lastTouchedAt).getTime()
  );
}

/**
 * A grade from the dry run can stand in for a new call when it graded this item as an idea, of
 * this type, against today's criteria, after the item last changed.
 */
export function dryRunGradeUsable(
  item: {
    graded: boolean;
    landing: string;
    typeKey: string;
    verdicts: StoredVerdict[];
  },
  run: { createdAt: Date; sameVersions: boolean },
  now: { typeKey: string; lastTouchedAt: Date },
): boolean {
  return (
    item.graded &&
    item.landing === 'idea' &&
    item.typeKey === now.typeKey &&
    run.sameVersions &&
    new Date(run.createdAt).getTime() >= now.lastTouchedAt.getTime()
  );
}

export interface PrefillEvidence {
  pieceKey: string;
  criterionKey: string;
  kind: EvidenceKind;
  grade: EvidenceGrade;
  quote: string;
  /** `old-roadmap:<code>:<source id>`: two quotes from one old source count as one source. */
  sourceRef: string;
  sourceLabel: string;
}

/**
 * The evidence the copy pre-fills from a graded item: every verified quote behind a met or partly
 * met criterion, graded as code decided. Missing criteria get nothing ("missing" means not shown
 * yet). The model's own grade is never used.
 */
export function prefillEvidence(
  code: string,
  verdicts: StoredVerdict[],
): PrefillEvidence[] {
  return verdicts.flatMap((v) =>
    v.verdict === 'missing'
      ? []
      : v.evidence.map((e) => ({
          pieceKey: v.pieceKey,
          criterionKey: v.criterionKey,
          kind: e.kind,
          grade: v.verdict as EvidenceGrade,
          quote: e.quote,
          sourceRef: `old-roadmap:${code}:${e.sourceId}`.slice(0, 500),
          sourceLabel: `Old Roadmap ${code}: ${e.label}`.slice(0, 200),
        })),
  );
}
