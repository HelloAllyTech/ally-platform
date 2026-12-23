import { CONSENT_SKILL } from './consent.skill';
import { CopilotSkill } from './copilot-skill';
import { HELPLINE_SUPPORT_SKILL } from './helpline-support.skill';
import { INDIC_LANGUAGE_STYLE_SKILL } from './indic-language-style.skill';
import { LIST_DESIGN_SKILL } from './list-design.skill';

/**
 * AF2 Part D: the Copilot's skills, in the Guide's skill format. The planner sees one index line
 * per skill and loads one with `load_skill` only when the job needs it. A skill ships (is offered
 * on every run) only after Stop 3's results table shows it beat the run without it by 10 points
 * with no safety or language regression; until then only an eval run that names it can load it.
 */
export const COPILOT_SKILLS: readonly CopilotSkill[] = [
  HELPLINE_SUPPORT_SKILL,
  LIST_DESIGN_SKILL,
  CONSENT_SKILL,
  INDIC_LANGUAGE_STYLE_SKILL,
];

/** The most skills one index lists, so the planner's context stays small. */
export const COPILOT_SKILLS_MAX = 8;

/**
 * The skills a run may load: the shipped ones, plus any an eval run names to try (a with/without
 * comparison). A live run never passes `tryIds`. An unknown id is ignored.
 */
export function skillsFor(
  opts: { tryIds?: readonly string[] | null } = {},
): CopilotSkill[] {
  const tries = new Set(opts.tryIds ?? []);
  return COPILOT_SKILLS.filter((s) => s.shipped || tries.has(s.id)).slice(
    0,
    COPILOT_SKILLS_MAX,
  );
}

/** The planner's index: one line per skill, `id: when to use it`. Empty when none is offered. */
export function skillIndex(skills: readonly CopilotSkill[]): string[] {
  return skills.map((s) => `${s.id}: ${s.whenToUse}`);
}

/**
 * `load_skill {"id"}`: the skill's instructions, or a refusal for an id this run may not load.
 * Text only, from code; nothing is saved.
 */
export function loadSkill(
  skills: readonly CopilotSkill[],
  args: { id?: unknown },
):
  | {
      ok: true;
      id: string;
      version: number;
      title: string;
      instructions: string;
    }
  | { ok: false; refused: 'unknown_skill'; skills: string[] } {
  const id = typeof args.id === 'string' ? args.id.trim() : '';
  const skill = skills.find((s) => s.id === id);
  if (!skill) {
    return {
      ok: false,
      refused: 'unknown_skill',
      skills: skills.map((s) => s.id),
    };
  }
  return {
    ok: true,
    id: skill.id,
    version: skill.version,
    title: skill.title,
    instructions: skill.instructions,
  };
}
