import type { IdeaStage } from 'src/product-planning/util/plan-stage.util';

/**
 * The stages the Hub shows on an Opportunity (chunk 10d): three steps, To build → Building →
 * Released, plus Not pursuing and Archived. An imported Opportunity's stage is its old Roadmap
 * item's `ideaStage`, mapped here; a Hub-born one's comes from its own columns.
 */
export const HUB_STAGES = [
  'to_build',
  'building',
  'released',
  'not_pursuing',
  'archived',
] as const;
export type HubStage = (typeof HUB_STAGES)[number];

/** The stages a person can set by hand on a Hub-born Opportunity (Not pursuing and Archived have their own actions). */
export const HUB_MANUAL_STAGES = ['to_build', 'building', 'released'] as const;
export type HubManualStage = (typeof HUB_MANUAL_STAGES)[number];

/** Stages that never ask for a leader. */
const SETTLED: ReadonlySet<HubStage> = new Set([
  'released',
  'not_pursuing',
  'archived',
]);

export const isSettled = (stage: HubStage) => SETTLED.has(stage);

/** The old Roadmap's stage, as the Hub shows it. Rough idea to Planned are all still To build. */
export function hubStageOf(stage: IdeaStage): HubStage {
  switch (stage) {
    case 'building':
      return 'building';
    case 'released':
      return 'released';
    case 'not_pursuing':
      return 'not_pursuing';
    case 'archived':
      return 'archived';
    default:
      return 'to_build';
  }
}

/** The Hub stage a hand pick on an imported Opportunity sends to the old Roadmap's stage route. */
export function ideaStageFor(stage: HubStage): IdeaStage {
  return stage === 'to_build' ? 'planned' : stage;
}

export interface BornLifecycle {
  stageOverride?: string | null;
  releasedAt?: Date | string | null;
  notPursuingAt?: Date | string | null;
  archivedAt?: Date | string | null;
}

/** A Hub-born Opportunity's stage: archived, then not pursuing, then released, then a hand-set stage. */
export function bornStage(o: BornLifecycle): HubStage {
  if (o.archivedAt) return 'archived';
  if (o.notPursuingAt) return 'not_pursuing';
  if (o.releasedAt) return 'released';
  if (o.stageOverride === 'building') return 'building';
  return 'to_build';
}

/** "Needs a leader" is only for an Opportunity still to build or being built, with nobody leading it. */
export function needsLeader(stage: HubStage, hasLeader: boolean): boolean {
  return !hasLeader && !isSettled(stage);
}

/** 'YYYY-MM' with a real month, or null. */
export function validMonth(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
