import {
  ROLEPLAY_INTERVIEW_BRIEF_LIMITS,
  ROLEPLAY_INTERVIEW_PLAN_LIMITS,
} from '../constants/roleplay-interview.constants';
import {
  RoleplayInterviewMoment,
  RoleplayInterviewPlan,
  RoleplayInterviewPlanState,
} from '../type/roleplay-interview.type';
import {
  PlanStateBand,
  planLadderProblems,
  RUPTURE_STATE,
} from './roleplay-plan-states.util';

/** One state as the trainer left it on the plan card. */
export interface PlanStateEdit {
  name: string;
  guidelines: string;
  scoreLower: number;
  scoreUpper: number;
  /** The state's name before the edit, so its learning moments follow a rename. */
  from?: string;
}

export type PlanStateEditResult =
  | {
      ok: true;
      plan: RoleplayInterviewPlan;
      /** Moments whose state was removed, and where each went. */
      movedMoments: { opening: string; from: string; to: string }[];
    }
  | { ok: false; errors: string[] };

/**
 * The trainer's own edit of a plan's states (names, guidelines, score ranges, adding or removing
 * one), held to the same rules as a plan the agent proposes: Rupture first and below 0, the
 * starting state next and from 0, Ready to end last, ranges meeting and at least 50 wide. The
 * starting state is always the one after Rupture. Learning moments follow a renamed state; a
 * moment whose state was removed moves to the state now in its place.
 */
export function applyPlanStateEdits(
  plan: RoleplayInterviewPlan,
  edits: PlanStateEdit[],
): PlanStateEditResult {
  const limits = ROLEPLAY_INTERVIEW_PLAN_LIMITS;
  const errors: string[] = [];
  const states: RoleplayInterviewPlanState[] = (edits ?? []).map(
    (edit, index) => ({
      name: String(edit?.name ?? '')
        .trim()
        .slice(0, 80),
      guidelines: String(edit?.guidelines ?? '')
        .trim()
        .slice(0, ROLEPLAY_INTERVIEW_BRIEF_LIMITS.longText),
      scoreLower: Number(edit?.scoreLower),
      scoreUpper: Number(edit?.scoreUpper),
      ...(index === 1 ? { starting: true } : {}),
    }),
  );

  if (states.length < limits.minStates || states.length > limits.maxStates) {
    errors.push(
      `A plan has ${limits.minStates} to ${limits.maxStates} states, Rupture and Ready to end included.`,
    );
  }
  const seen = new Set<string>();
  states.forEach((state, index) => {
    const label = state.name || `State ${index + 1}`;
    if (!state.name) errors.push(`State ${index + 1} needs a name.`);
    if (!state.guidelines) {
      errors.push(`"${label}" needs guidelines: how the client behaves in it.`);
    }
    if (
      !Number.isInteger(state.scoreLower) ||
      !Number.isInteger(state.scoreUpper)
    ) {
      errors.push(`"${label}" needs a whole-number score range.`);
    }
    const key = state.name.toLowerCase();
    if (state.name && seen.has(key)) {
      errors.push(
        `Two states are called "${state.name}". Each needs its own name.`,
      );
    }
    seen.add(key);
  });
  if (!errors.length) {
    errors.push(...planLadderProblems(states as PlanStateBand[]).map(plain));
  }
  if (errors.length) return { ok: false, errors };

  // Moments follow a renamed state; one whose state is gone moves to the state in its place.
  const oldStates = plan.states ?? [];
  const renamed = new Map<string, string>();
  (edits ?? []).forEach((edit, index) => {
    const from = String(edit?.from ?? '').trim();
    if (from) renamed.set(from.toLowerCase(), states[index].name);
  });
  const byName = new Map(states.map((s) => [s.name.toLowerCase(), s.name]));
  const movedMoments: { opening: string; from: string; to: string }[] = [];
  const placeFor = (name: string): { state: string; moved: boolean } => {
    const key = name.toLowerCase();
    const kept = renamed.get(key) ?? byName.get(key);
    if (kept && kept.toLowerCase() !== RUPTURE_STATE.toLowerCase()) {
      return { state: kept, moved: false };
    }
    const oldIndex = oldStates.findIndex((s) => s.name.toLowerCase() === key);
    const index = Math.min(Math.max(oldIndex, 1), states.length - 1);
    return { state: states[index].name, moved: true };
  };
  const learningMoments: RoleplayInterviewMoment[] | undefined =
    plan.learningMoments?.map((moment) => {
      const { state, moved } = placeFor(moment.state);
      if (moved) {
        movedMoments.push({
          opening: moment.opening,
          from: moment.state,
          to: state,
        });
      }
      return { ...moment, state };
    });

  return {
    ok: true,
    plan: {
      ...plan,
      states,
      ...(learningMoments ? { learningMoments } : {}),
    },
    movedMoments,
  };
}

/** The ladder rules speak to the model in field paths; the trainer reads plain sentences. */
function plain(problem: string): string {
  return problem
    .replace(/^states\[0\] must be "([^"]+)"$/, 'The first state must be "$1".')
    .replace(
      /^mark exactly one state starting: true \(the one after Rupture\)$/,
      'The state after Rupture is where every session starts.',
    )
    .replace(/^states needs /, 'A plan needs ')
    .replace(/^the /, 'The ')
    .replace(/^ranges must meet: /, 'Score ranges must meet: ')
    .replace(/([^.])$/, '$1.');
}

/** The edited states, written for the chat (and the model, which reads the history). */
export function describePlanStateEdit(
  plan: RoleplayInterviewPlan,
  movedMoments: { opening: string; from: string; to: string }[],
): string {
  const lines = [
    `You edited the states on the plan card. The plan is now version ${plan.version}:`,
    ...plan.states.map(
      (s) =>
        `- ${s.name} (${s.scoreLower} to ${s.scoreUpper})${s.starting ? ', where every session starts' : ''}`,
    ),
  ];
  if (movedMoments.length) {
    lines.push(
      'Learning moments moved because their state was removed:',
      ...movedMoments.map((m) => `- "${m.opening}": ${m.from} → ${m.to}`),
    );
  }
  lines.push(
    'Approve the plan when it looks right, or ask me to change anything else.',
  );
  return lines.join('\n');
}
