/**
 * What a counselor's Lab call sends the debrief (decision 1 of "Roleplay Lab:
 * debriefs after counselor calls"): the transcript from the run log, the
 * language, and the call's focus skills with what good and poor look like for
 * each, in the generic shape the debrief module takes
 * (`DebriefSessionInputService.submit`). The skills' words come from the skill
 * library in ally-ai-learn (ING-001), relayed through the worker's catalog,
 * so the debrief coaches on the same behaviours the Lab's skills report
 * levels. Nothing here is copied into ally-be by hand.
 */
import type {
  DebriefSessionInput,
  SuppliedSkill,
} from 'src/debrief/util/debrief-session-source.util';
import type { RoleplayLabTranscriptLine } from 'src/roleplay-lab/entity/roleplay-lab-run.entity';
import type { RoleplayLabFocusSkill } from 'src/roleplay-lab/type/roleplay-lab.types';
import { labSkills } from './lab-score';

/**
 * Whether a released Lab roleplay gives counselors a debrief (decision 4): its
 * `scenarios` row's `metadata.feedbackTabs.debrief`, the same switch old
 * roleplays use. On unless staff switched it off.
 */
export function labDebriefOn(metadata: unknown): boolean {
  const tabs = (metadata as { feedbackTabs?: { debrief?: unknown } } | null)
    ?.feedbackTabs;
  return tabs?.debrief !== false;
}

/** The scenario metadata with the debrief switch set, everything else kept. */
export function withLabDebrief(
  metadata: Record<string, unknown> | null | undefined,
  on: boolean,
): Record<string, unknown> {
  const m = metadata ?? {};
  const tabs =
    m.feedbackTabs && typeof m.feedbackTabs === 'object'
      ? (m.feedbackTabs as Record<string, unknown>)
      : {};
  return { ...m, feedbackTabs: { ...tabs, debrief: on } };
}

/** The debrief input's `source` for a Lab call. */
export const LAB_DEBRIEF_SOURCE = 'roleplay_lab';

/** The run log's transcript as debrief turns: the player is the learner. */
export function labDebriefTurns(
  transcript: RoleplayLabTranscriptLine[] | null | undefined,
): DebriefSessionInput['turns'] {
  return [...(transcript ?? [])]
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
    .map((l) => ({
      speaker:
        l.speaker === 'player' ? ('learner' as const) : ('character' as const),
      text: typeof l.text === 'string' ? l.text : '',
    }));
}

/**
 * The focus skills from the worker's catalog: each one's name and definition,
 * its basic and advanced behaviours as "good", its unhelpful ones as "poor" —
 * exactly what the roleplay assesses (skipped behaviours left out). Only the
 * skills the call's report levels, when it levels any.
 */
export function labDebriefSkillsFromCatalog(
  focusSkills: RoleplayLabFocusSkill[],
  report: unknown,
): SuppliedSkill[] {
  const levelled = new Set(labSkills(report).map((s) => s.skill));
  return focusSkills
    .filter((s) => !levelled.size || levelled.has(s.code))
    .map((s) => ({
      name: s.name,
      ...(s.definition ? { definition: s.definition } : {}),
      good: (s.behaviours ?? [])
        .filter((b) => b.kind === 'basic' || b.kind === 'advanced')
        .map((b) => b.text),
      poor: (s.behaviours ?? [])
        .filter((b) => b.kind === 'unhelpful')
        .map((b) => b.text),
    }));
}

/**
 * When the catalog can't be read: the skills as the call's report names them.
 * Its "shown" and "missing" are the library's helping behaviours, its
 * "unhelpful" the poor ones seen in this call — the same words, fewer of the
 * poor ones.
 */
export function labDebriefSkillsFromReport(report: unknown): SuppliedSkill[] {
  return labSkills(report)
    .filter((s) => s.name)
    .map((s) => ({
      name: s.name,
      good: [...s.shown, ...s.missing],
      poor: s.unhelpful.map((u) => u.behaviour).filter(Boolean),
    }));
}

export function labDebriefInput(input: {
  language: string;
  transcript: RoleplayLabTranscriptLine[] | null | undefined;
  skills: SuppliedSkill[];
}): DebriefSessionInput {
  return {
    source: LAB_DEBRIEF_SOURCE,
    language: input.language || 'en',
    turns: labDebriefTurns(input.transcript),
    skills: input.skills,
    // Every Lab roleplay is at the lowest risk rung ("not at risk"): a cue is a
    // safety moment (Standard), as the released scenario row's own choice says.
  };
}
