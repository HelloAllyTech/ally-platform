import { ROLEPLAY_TYPES, RoleplayType } from '../constants/roleplay-types.data';
import {
  RoleplayInterviewBrief,
  RoleplayInterviewDifficulty,
} from '../type/roleplay-interview.type';

/**
 * The state ladder rules from Ankita's "Roleplay Brief and Plan" (2026-12-01): every ladder runs
 * from Rupture (below 0) through a starting state (from 0) and the middle states to Ready to end;
 * ranges are contiguous and at least 50 wide, shorter for easier, shorter or narrower roleplays and
 * wider for harder, longer or broader ones; the number of learning moments follows the duration.
 */

export const RUPTURE_STATE = 'Rupture';
export const READY_TO_END_STATE = 'Ready to end';
/** The platform's own floor (validateSimulationStates' MIN_STATE_GAP). */
export const MIN_STATE_WIDTH = 50;

export type RoleplayDurationBand = 'brief' | 'short' | 'medium' | 'extended';

/** Brief 2-5 min, short 5-10, medium 10-15, extended 15-25. */
export function durationBand(
  lengthMinutes: number | undefined,
): RoleplayDurationBand | null {
  if (typeof lengthMinutes !== 'number' || !(lengthMinutes > 0)) return null;
  if (lengthMinutes <= 5) return 'brief';
  if (lengthMinutes <= 10) return 'short';
  if (lengthMinutes <= 15) return 'medium';
  return 'extended';
}

/** Learning moments for the duration: brief and short 2-3, medium 3-4, extended 5-6. */
export function momentRange(band: RoleplayDurationBand | null): {
  min: number;
  max: number;
} {
  switch (band) {
    case 'brief':
    case 'short':
      return { min: 2, max: 3 };
    case 'medium':
      return { min: 3, max: 4 };
    case 'extended':
      return { min: 5, max: 6 };
    default:
      return { min: 2, max: 6 };
  }
}

const DIFFICULTY_STEP: Record<RoleplayInterviewDifficulty, number> = {
  EASY: 0,
  MEDIUM: 10,
  HARD: 20,
};
const DURATION_STEP: Record<RoleplayDurationBand, number> = {
  brief: 0,
  short: 10,
  medium: 20,
  extended: 30,
};

/**
 * A state width to start from: 50, wider for a harder or longer roleplay and for a broad
 * competency (many helpful behaviours, or more than one competency).
 */
export function suggestedStateWidth(
  brief: RoleplayInterviewBrief,
  helpfulBehaviours = brief.behaviours?.helpful?.length ?? 0,
): number {
  const band = durationBand(brief.lengthMinutes);
  const breadth =
    (helpfulBehaviours > 8 ? 20 : helpfulBehaviours > 4 ? 10 : 0) +
    ((brief.competencyIds?.length ?? 0) > 1 ? 10 : 0);
  return (
    MIN_STATE_WIDTH +
    (brief.difficulty ? DIFFICULTY_STEP[brief.difficulty] : 10) +
    (band ? DURATION_STEP[band] : 10) +
    breadth
  );
}

export function roleplayTypeById(id: unknown): RoleplayType | null {
  const key = String(id ?? '')
    .trim()
    .toLowerCase();
  return ROLEPLAY_TYPES.find((t) => t.id === key) ?? null;
}

/** One type's ladder laid out at a width, as the plan would carry it. */
export function ladderAtWidth(
  type: RoleplayType,
  width: number,
): { name: string; scoreLower: number; scoreUpper: number; starting?: true }[] {
  const middle = type.ladder.slice(1);
  return [
    { name: RUPTURE_STATE, scoreLower: -width, scoreUpper: 0 },
    ...middle.map((name, index) => ({
      name,
      scoreLower: index * width,
      scoreUpper: (index + 1) * width,
      ...(name === type.startingState ? { starting: true as const } : {}),
    })),
  ];
}

export interface PlanStateBand {
  name: string;
  scoreLower: number;
  scoreUpper: number;
  starting?: boolean;
}

/**
 * What is wrong with a plan's ladder: Rupture first and below 0, the starting state next and
 * from 0 (a session starts at 0), Ready to end last, ranges contiguous and at least 50 wide.
 */
export function planLadderProblems(states: PlanStateBand[]): string[] {
  const errors: string[] = [];
  if (states.length < 3) {
    errors.push(
      'states needs at least Rupture, a starting state and Ready to end',
    );
    return errors;
  }
  const first = states[0];
  const last = states[states.length - 1];
  if (first.name.toLowerCase() !== RUPTURE_STATE.toLowerCase()) {
    errors.push(`states[0] must be "${RUPTURE_STATE}"`);
  } else if (!(first.scoreLower < 0 && first.scoreUpper === 0)) {
    errors.push(
      `"${RUPTURE_STATE}" runs below 0 and ends at 0 (e.g. -${MIN_STATE_WIDTH} to 0)`,
    );
  }
  if (last.name.toLowerCase() !== READY_TO_END_STATE.toLowerCase()) {
    errors.push(`the last state must be "${READY_TO_END_STATE}"`);
  }
  const starting = states.filter((s) => s.starting);
  if (starting.length !== 1) {
    errors.push(
      'mark exactly one state starting: true (the one after Rupture)',
    );
  } else if (starting[0] !== states[1]) {
    errors.push('the starting state comes straight after Rupture');
  }
  if (states[1] && states[1].scoreLower !== 0) {
    errors.push(
      `the starting state "${states[1].name}" starts at 0: every session starts at score 0`,
    );
  }
  states.forEach((state, index) => {
    if (state.scoreUpper - state.scoreLower < MIN_STATE_WIDTH) {
      errors.push(
        `"${state.name}" is ${state.scoreUpper - state.scoreLower} wide; every state is at least ${MIN_STATE_WIDTH}`,
      );
    }
    const next = states[index + 1];
    if (next && next.scoreLower !== state.scoreUpper) {
      errors.push(
        `ranges must meet: "${state.name}" ends at ${state.scoreUpper} but "${next.name}" starts at ${next.scoreLower}`,
      );
    }
  });
  return errors;
}
