import { ROLEPLAY_TYPES } from '../constants/roleplay-types.data';
import { QUESTION_BRIEF_FIELDS } from '../type/roleplay-interview.type';
import { normaliseAgentOptions } from 'src/llm-agent/runtime/agent-question.util';
import { v4 as uuidv4 } from 'uuid';
import {
  roleplaySettingsForMode,
  ROLEPLAY_DESIGN_MODES,
  RoleplayDesignMode,
} from 'src/learn/util/roleplay-design.util';
import {
  ROLEPLAY_INTERVIEW_DIFFICULTIES,
  ROLEPLAY_INTERVIEW_GENDERS,
  RoleplayInterviewBrief,
  RoleplayInterviewGender,
  RoleplayInterviewGeneration,
  RoleplayInterviewMoment,
  RoleplayInterviewPlan,
  RoleplayInterviewPlanState,
  RoleplayInterviewQuestion,
  RoleplayInterviewQuestionOption,
} from '../type/roleplay-interview.type';
import {
  durationBand,
  momentRange,
  PlanStateBand,
  planLadderProblems,
  repairPlanLadder,
  roleplayTypeById,
  RUPTURE_STATE,
  suggestedStateWidth,
} from './roleplay-plan-states.util';
import {
  BROWSE_CHARACTER_VALUE,
  BROWSE_COMPETENCY_VALUE,
  CREATE_COMPETENCY_VALUE,
  NEW_CHARACTER_VALUE,
  ROLEPLAY_INTERVIEW_BRIEF_LIMITS,
  ROLEPLAY_INTERVIEW_PLAN_LIMITS,
  ROLEPLAY_INTERVIEW_QUESTION_LIMITS,
} from '../constants/roleplay-interview.constants';

/**
 * The roleplay interview's brief and plan, as pure functions: what is still
 * needed, how a model's patch is shaped and checked (the library lookups the
 * patch needs are the tools service's), how a proposed plan is validated and
 * what approval hands the frontend.
 */

const text = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const flat = value.trim();
  if (!flat) return undefined;
  return flat.length > max ? flat.slice(0, max) : flat;
};

const textList = (value: unknown, maxItems: number, maxChars: number) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value
            .map((entry) => text(entry, maxChars))
            .filter((entry): entry is string => Boolean(entry)),
        ),
      ].slice(0, maxItems)
    : [];

/** Human labels for the REQUIRED brief fields that are still missing. */
export function stillNeeded(brief: RoleplayInterviewBrief | null | undefined) {
  const b = brief ?? {};
  const missing: string[] = [];
  if (!b.learners?.who?.trim()) missing.push('who the learners are');
  if (!b.goal?.trim()) missing.push('what the learner should be able to do');
  // A competency counts only once the server has named it from the library.
  const ids = b.competencyIds ?? [];
  const names = b.competencyNames ?? [];
  if (!ids.length || names.length !== ids.length) missing.push('a competency');
  if (!b.mode || !ROLEPLAY_DESIGN_MODES.includes(b.mode)) {
    missing.push('the mode');
  }
  if (!b.client?.description?.trim() && !b.client?.characterId) {
    missing.push('the client');
  }
  return missing;
}

/** Brief keys update_brief accepts. Anything else is reported back as ignored. */
export const BRIEF_PATCH_KEYS = [
  'learners',
  'learnerProfileId',
  'goal',
  'competencyIds',
  'mode',
  'difficulty',
  'client',
  'setting',
  'languages',
  'behaviours',
  'triggerWarningIds',
  'lengthMinutes',
  'notes',
] as const;

/**
 * What a patch asks for, shaped but not yet checked against the library:
 * ids the tools service must resolve, and plain fields already final. `null`
 * on a field clears it. `notes` appends.
 */
export interface ShapedBriefPatch {
  fields: Partial<RoleplayInterviewBrief>;
  clear: Set<keyof RoleplayInterviewBrief>;
  competencyIds?: string[];
  learnerProfileId?: string;
  characterId?: string | null;
  languageIds?: string[];
  triggerWarningIds?: string[];
  errors: string[];
  ignoredKeys: string[];
}

export function shapeBriefPatch(
  input: Record<string, any>,
  current: RoleplayInterviewBrief,
): ShapedBriefPatch {
  const limits = ROLEPLAY_INTERVIEW_BRIEF_LIMITS;
  const out: ShapedBriefPatch = {
    fields: {},
    clear: new Set(),
    errors: [],
    ignoredKeys: [],
  };
  const patch = input ?? {};
  for (const key of Object.keys(patch)) {
    if (!(BRIEF_PATCH_KEYS as readonly string[]).includes(key)) {
      out.ignoredKeys.push(key);
    }
  }
  const has = (key: string) => Object.prototype.hasOwnProperty.call(patch, key);
  const isNull = (key: string) => has(key) && patch[key] === null;

  if (has('learners')) {
    if (isNull('learners')) out.clear.add('learners');
    else {
      // A card answer arrives as plain text ("Helpline volunteers"), not { who }.
      const who = text(
        typeof patch.learners === 'string'
          ? patch.learners
          : patch.learners?.who,
        limits.shortText,
      );
      const prior = text(patch.learners?.priorExperience, limits.shortText);
      const merged = {
        who: who ?? current.learners?.who ?? '',
        ...((prior ?? current.learners?.priorExperience)
          ? { priorExperience: prior ?? current.learners?.priorExperience }
          : {}),
      };
      if (!merged.who)
        out.errors.push('learners.who must be a short description');
      else out.fields.learners = merged;
    }
  }
  if (has('learnerProfileId')) {
    if (isNull('learnerProfileId')) {
      out.clear.add('learnerProfileId');
      out.clear.add('learnerProfileName');
    } else out.learnerProfileId = String(patch.learnerProfileId ?? '').trim();
  }
  if (has('goal')) {
    if (isNull('goal')) out.clear.add('goal');
    else {
      const goal = text(patch.goal, limits.longText);
      if (goal) out.fields.goal = goal;
      else out.errors.push('goal must be a sentence');
    }
  }
  if (has('competencyIds')) {
    const ids = textList(patch.competencyIds, limits.maxCompetencies + 1, 64);
    if (ids.length > limits.maxCompetencies) {
      out.errors.push(`at most ${limits.maxCompetencies} competencies`);
    } else if (!ids.length) {
      out.clear.add('competencyIds');
      out.clear.add('competencyNames');
    } else out.competencyIds = ids;
  }
  if (has('mode')) {
    if (isNull('mode')) out.clear.add('mode');
    else if (ROLEPLAY_DESIGN_MODES.includes(patch.mode)) {
      out.fields.mode = patch.mode as RoleplayDesignMode;
    } else {
      out.errors.push(
        `mode must be one of ${ROLEPLAY_DESIGN_MODES.join(', ')}`,
      );
    }
  }
  if (has('difficulty')) {
    // Trainers say beginner / intermediate / advanced (Ankita's levels); stored as before.
    const value =
      (
        {
          BEGINNER: 'EASY',
          INTERMEDIATE: 'MEDIUM',
          ADVANCED: 'HARD',
        } as Record<string, string>
      )[String(patch.difficulty ?? '').toUpperCase()] ??
      String(patch.difficulty ?? '').toUpperCase();
    if (isNull('difficulty')) out.clear.add('difficulty');
    else if (
      (ROLEPLAY_INTERVIEW_DIFFICULTIES as readonly string[]).includes(value)
    ) {
      out.fields.difficulty = value as RoleplayInterviewBrief['difficulty'];
    } else
      out.errors.push(
        'difficulty must be beginner (EASY), intermediate (MEDIUM) or advanced (HARD)',
      );
  }
  if (has('client')) {
    if (isNull('client')) out.clear.add('client');
    else {
      // A bare string is read as the client's description.
      const raw: Record<string, any> =
        typeof patch.client === 'object' && patch.client
          ? patch.client
          : { description: patch.client };
      const description =
        'description' in raw
          ? raw.description === null
            ? undefined
            : text(raw.description, limits.longText)
          : current.client?.description;
      out.fields.client = {
        ...(description ? { description } : {}),
      };
      if ('characterId' in raw) {
        out.characterId =
          raw.characterId === null
            ? null
            : String(raw.characterId ?? '').trim() || null;
      } else if (current.client?.characterId) {
        out.fields.client.characterId = current.client.characterId;
        out.fields.client.characterName = current.client.characterName;
        if (current.client.characterStory) {
          out.fields.client.characterStory = current.client.characterStory;
        }
      }
    }
  }
  if (has('setting')) {
    if (isNull('setting')) out.clear.add('setting');
    else {
      const setting = text(patch.setting, limits.longText);
      if (setting) out.fields.setting = setting;
    }
  }
  if (has('languages')) {
    const ids = (Array.isArray(patch.languages) ? patch.languages : [])
      .map((entry: any) =>
        String(
          entry && typeof entry === 'object'
            ? (entry.languageId ?? entry.code ?? '')
            : (entry ?? ''),
        ).trim(),
      )
      .filter(Boolean);
    if (ids.length > limits.maxLanguages) {
      out.errors.push(`at most ${limits.maxLanguages} languages`);
    } else if (!ids.length) out.clear.add('languages');
    else out.languageIds = [...new Set<string>(ids)];
  }
  if (has('behaviours')) {
    if (isNull('behaviours')) out.clear.add('behaviours');
    else {
      out.fields.behaviours = {
        helpful:
          patch.behaviours && 'helpful' in patch.behaviours
            ? textList(
                patch.behaviours.helpful,
                limits.maxBehaviours,
                limits.shortText,
              )
            : (current.behaviours?.helpful ?? []),
        unhelpful:
          patch.behaviours && 'unhelpful' in patch.behaviours
            ? textList(
                patch.behaviours.unhelpful,
                limits.maxBehaviours,
                limits.shortText,
              )
            : (current.behaviours?.unhelpful ?? []),
      };
    }
  }
  if (has('triggerWarningIds')) {
    const ids = textList(patch.triggerWarningIds, 20, 64);
    if (!ids.length) out.clear.add('triggerWarningIds');
    else out.triggerWarningIds = ids;
  }
  if (has('lengthMinutes')) {
    const minutes = Number(patch.lengthMinutes);
    if (isNull('lengthMinutes')) out.clear.add('lengthMinutes');
    else if (
      Number.isFinite(minutes) &&
      minutes >= 1 &&
      minutes <= limits.maxLengthMinutes
    ) {
      out.fields.lengthMinutes = Math.round(minutes);
    } else {
      out.errors.push(`lengthMinutes must be 1 to ${limits.maxLengthMinutes}`);
    }
  }
  if (has('notes')) {
    const added = textList(patch.notes, limits.maxNotes, limits.longText);
    out.fields.notes = [...new Set([...(current.notes ?? []), ...added])].slice(
      -limits.maxNotes,
    );
  }
  return out;
}

/** Apply a resolved patch: plain fields replace, cleared keys go. */
export function applyBriefPatch(
  current: RoleplayInterviewBrief,
  fields: Partial<RoleplayInterviewBrief>,
  clear: Set<keyof RoleplayInterviewBrief>,
): RoleplayInterviewBrief {
  const next: RoleplayInterviewBrief = { ...current, ...fields };
  for (const key of clear) delete next[key];
  if (next.client && !next.client.description && !next.client.characterId) {
    delete next.client;
  }
  return next;
}

// ── Plan ────────────────────────────────────────────────────────────────────

/** Validate a proposed plan; on success the plan with server-set fields. */
export function validatePlan(
  input: Record<string, any>,
  brief: RoleplayInterviewBrief,
  version: number,
):
  | { ok: true; plan: RoleplayInterviewPlan; repairs: string[] }
  | { ok: false; errors: string[] } {
  const limits = ROLEPLAY_INTERVIEW_PLAN_LIMITS;
  const errors: string[] = [];
  // What code fixed instead of refusing, told back to the agent with the saved plan.
  const repairs: string[] = [];
  const long = ROLEPLAY_INTERVIEW_BRIEF_LIMITS.longText;
  const need = (value: unknown, path: string, max = long) => {
    const value_ = text(value, max);
    if (!value_) errors.push(`${path} is required`);
    return value_ ?? '';
  };
  const title = need(input?.title, 'title', 120);
  // The scenario (Ankita's plan, step 2): where, when and why, and the learner's role.
  const scenario = need(input?.scenario, 'scenario', 700);
  const sheet = input?.characterSheet ?? {};
  const characterSheet = {
    // A library character keeps its library name.
    name:
      brief.client?.characterName ??
      oneName(need(sheet.name, 'characterSheet.name', 120), errors),
    summary: need(sheet.summary, 'characterSheet.summary'),
    hides: need(sheet.hides, 'characterSheet.hides'),
    opensUpWhen: need(sheet.opensUpWhen, 'characterSheet.opensUpWhen'),
    speaks: need(sheet.speaks, 'characterSheet.speaks'),
    ...newCharacterIdentity(sheet, brief, errors),
  };
  // The roleplay type (Ankita's types library): the conversation shape and default ladder.
  const type = roleplayTypeById(input?.roleplayType?.id);
  if (!type) {
    // The ids themselves, so the fix needs no extra lookup.
    errors.push(
      `roleplayType.id must be one of: ${ROLEPLAY_TYPES.map((t) => t.id).join(', ')}. ` +
        'get_roleplay_type gives the closest one with its ladder laid out for this roleplay',
    );
  }
  const typeReason = need(
    input?.roleplayType?.reason,
    'roleplayType.reason',
    300,
  );
  // The state ladder: Rupture, the starting state, the middle states, Ready to end, with ranges.
  const parsedStates: RoleplayInterviewPlanState[] = (
    Array.isArray(input?.states) ? input.states : []
  )
    .map((state: any) => ({
      name: text(state?.name, 80) ?? '',
      guidelines: text(state?.guidelines, long) ?? '',
      scoreLower: Number(state?.scoreLower),
      scoreUpper: Number(state?.scoreUpper),
      ...(state?.starting === true ? { starting: true } : {}),
    }))
    .filter(
      (state: RoleplayInterviewPlanState) => state.name || state.guidelines,
    );
  // The ladder's shape is arithmetic, so code lays it out rather than refusing it: order,
  // starting state, and ranges end to end (a missing range gets this roleplay's usual width).
  const laidOut = repairPlanLadder(parsedStates, suggestedStateWidth(brief));
  const states = laidOut.states;
  repairs.push(...laidOut.repairs);
  // "Starting", "Middle", "State 3": placeholders, not how the client is (Ankita, 2026-12-15).
  const placeholder = states.filter(
    (state) =>
      // "Middle check-in" too: a name that opens with its position says where, not how.
      /^(start(ing)?|middle|mid|state|stage|level)(\s*(state|stage)?\s*\d*)?$/i.test(
        state.name.trim(),
      ) || /^(middle|mid|midway|halfway)\b/i.test(state.name.trim()),
  );
  if (placeholder.length) {
    errors.push(
      `state names ${placeholder.map((s) => `"${s.name}"`).join(', ')} are placeholders: name ` +
        'each state for how the client is in it' +
        (type
          ? `, as the ${type.name} ladder does (${type.ladder.join(', ')})`
          : ' (get_roleplay_type gives the ladder)'),
    );
  }
  if (states.length > limits.maxStates) {
    errors.push(
      `states has at most ${limits.maxStates} entries, Rupture and Ready to end included`,
    );
  }
  states.forEach((state, index) => {
    if (!state.name || !state.guidelines) {
      errors.push(`states[${index}] needs a name and guidelines`);
    }
    if (
      !Number.isFinite(state.scoreLower) ||
      !Number.isFinite(state.scoreUpper)
    ) {
      errors.push(`states[${index}] needs scoreLower and scoreUpper`);
    }
  });
  if (
    states.every(
      (s) => Number.isFinite(s.scoreLower) && Number.isFinite(s.scoreUpper),
    )
  ) {
    errors.push(...planLadderProblems(states as PlanStateBand[]));
  }
  // Learning moments: an opening, the target behaviour it calls for, the temptation it invites,
  // and the state where it becomes available. Their number follows the duration.
  const range = momentRange(durationBand(brief.lengthMinutes));
  const rawMoments = Array.isArray(input?.moments) ? input.moments : [];
  const stateNames = new Set(states.map((s) => s.name.toLowerCase()));
  const learningMoments: RoleplayInterviewMoment[] = [];
  if (rawMoments.length > range.max) {
    repairs.push(
      `kept the first ${range.max} learning moments (this roleplay's length takes ${range.min}-${range.max})`,
    );
  }
  const canonicalState = new Map(
    states.map((s) => [s.name.trim().toLowerCase(), s.name]),
  );
  rawMoments.slice(0, range.max).forEach((m: any, index: number) => {
    if (typeof m === 'string' || !m || typeof m !== 'object') {
      errors.push(
        `moments[${index}] is an object: {opening, targetBehaviour, temptation, state}`,
      );
      return;
    }
    const moment = {
      opening: need(m.opening, `moments[${index}].opening`),
      targetBehaviour: need(
        m.targetBehaviour,
        `moments[${index}].targetBehaviour`,
        300,
      ),
      temptation: need(m.temptation, `moments[${index}].temptation`),
      state: need(m.state, `moments[${index}].state`, 80),
    };
    // "guarded" for "Guarded": the state is the same one, so take the ladder's spelling.
    moment.state =
      canonicalState.get(moment.state.trim().toLowerCase()) ?? moment.state;
    // The role instruction lists every opening whole, so each is one short line.
    const rawOpening = typeof m.opening === 'string' ? m.opening.trim() : '';
    if (rawOpening.length > MOMENT_OPENING_MAX_CHARS) {
      errors.push(
        `moments[${index}].opening is ${rawOpening.length} characters: keep it to one short line of at most ${MOMENT_OPENING_MAX_CHARS} (what the client says or does)`,
      );
    }
    if (/^(practi[sc]es?|skills?|goal|learners?)\b\s*:/i.test(moment.opening)) {
      errors.push(
        `moments[${index}].opening is a summary, not a moment: it is something the client says or does in the conversation`,
      );
    }
    if (
      moment.state &&
      (!stateNames.has(moment.state.toLowerCase()) ||
        moment.state.toLowerCase() === RUPTURE_STATE.toLowerCase())
    ) {
      errors.push(
        `moments[${index}].state "${moment.state}" must name one of the plan's states other than ${RUPTURE_STATE}: ` +
          states
            .filter((s) => s.name.toLowerCase() !== RUPTURE_STATE.toLowerCase())
            .map((s) => `"${s.name}"`)
            .join(', '),
      );
    }
    learningMoments.push(moment);
  });
  if (rawMoments.length < range.min) {
    errors.push(
      `moments needs ${range.min}-${range.max} entries for this roleplay's length`,
    );
  }
  const moments = learningMoments.map((m) => m.opening);
  const temptations = learningMoments.map((m) => m.temptation);
  const criteria = input?.passCriteria ?? {};
  const helpful = textList(criteria.helpful, limits.maxBehaviours, 300);
  const unhelpful = textList(criteria.unhelpful, limits.maxBehaviours, 300);
  if (!helpful.length)
    errors.push('passCriteria.helpful needs at least one behaviour');
  if (!unhelpful.length)
    errors.push('passCriteria.unhelpful needs at least one behaviour');
  const openingLine = need(input?.openingLine, 'openingLine', 500);
  if (!brief.mode) errors.push('the brief has no mode');
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    repairs,
    plan: {
      version,
      title,
      characterSheet,
      ...(type
        ? { roleplayType: { id: type.id, name: type.name, reason: typeReason } }
        : {}),
      scenario,
      learningMoments,
      moments,
      temptations,
      states,
      // No pass mark (Ankita, 2026-12-01): a standalone roleplay has none, and in a course the
      // pass is reaching the roleplay's last state, set when the course is saved.
      passCriteria: { helpful, unhelpful },
      openingLine,
      supports: roleplaySettingsForMode(brief.mode!, null),
    },
  };
}

/** What approval hands the frontend generation pipeline. */
export function composeGeneration(
  brief: RoleplayInterviewBrief,
  plan: RoleplayInterviewPlan,
): RoleplayInterviewGeneration {
  const sheet = plan.characterSheet;
  const lines: string[] = [];
  if (brief.client?.description) lines.push(brief.client.description);
  if (brief.client?.characterId) {
    lines.push(
      `Played by the Character Library character ${
        brief.client.characterName ?? sheet.name
      }.`,
    );
  }
  if (brief.setting) lines.push(`Setting: ${brief.setting}`);
  if (brief.client?.characterId && brief.client.characterStory) {
    lines.push(
      `Library story (every fact here wins over the summary below): ${brief.client.characterStory}`,
    );
  }
  lines.push(
    `Character: ${sheet.name} — ${sheet.summary}`,
    `What they hide: ${sheet.hides}`,
    `Opens up when: ${sheet.opensUpWhen}`,
    `How they speak: ${sheet.speaks}`,
  );
  if (!brief.client?.characterId && (sheet.age || sheet.gender)) {
    lines.push(
      `Age and gender: ${[sheet.age, sheet.gender].filter(Boolean).join(', ')}`,
    );
  }
  if (plan.scenario) lines.push(`Scenario: ${plan.scenario}`);
  if (plan.roleplayType) {
    lines.push(
      `Roleplay type: ${plan.roleplayType.name} (${plan.roleplayType.reason})`,
    );
  }
  const learning = momentLines(plan);
  lines.push(
    'Moments the character must create:',
    ...learning.moments.map((m) => `- ${m}`),
  );
  if (learning.temptations.length) {
    lines.push(
      'Temptations (moments that pull the learner towards an unhelpful behaviour):',
      ...learning.temptations.map((moment) => `- ${moment}`),
    );
  }
  lines.push(`Opening line: "${plan.openingLine}"`);
  if (brief.notes?.length) {
    lines.push('Trainer notes:', ...brief.notes.map((note) => `- ${note}`));
  }
  const agentTestCases = [
    'Helpful behaviours:',
    ...plan.passCriteria.helpful.map((b) => `- ${b}`),
    '',
    'Unhelpful behaviours:',
    ...plan.passCriteria.unhelpful.map((b) => `- ${b}`),
  ].join('\n');
  const competencyIds = brief.competencyIds ?? [];
  const persona = brief.client?.characterId
    ? undefined
    : {
        name: sheet.name,
        ...(sheet.age ? { age: sheet.age } : {}),
        ...(sheet.gender ? { gender: sheet.gender } : {}),
      };
  return {
    actorDescription: [APPROVED_PLAN_HEADER, ...lines].join('\n'),
    competencyId: competencyIds[0],
    competencyIds,
    competencyName: brief.competencyNames?.[0] ?? '',
    competencyNames: competencyIds.map(
      (_, i) => brief.competencyNames?.[i] ?? '',
    ),
    mode: brief.mode!,
    ...(brief.difficulty ? { difficulty: brief.difficulty } : {}),
    ...(brief.client?.characterId
      ? { characterId: brief.client.characterId }
      : {}),
    ...(brief.languages?.length ? { languages: brief.languages } : {}),
    agentTestCases,
    ...(brief.lengthMinutes ? { lengthMinutes: brief.lengthMinutes } : {}),
    ...(brief.triggerWarningIds?.length
      ? { triggerWarningIds: brief.triggerWarningIds }
      : {}),
    states: plan.states,
    title: plan.title,
    openingLine: plan.openingLine,
    ...(persona ? { persona } : {}),
    moments: learning.moments,
    ...(learning.temptations.length
      ? { temptations: learning.temptations }
      : {}),
    passCriteria: {
      helpful: plan.passCriteria?.helpful ?? [],
      unhelpful: plan.passCriteria?.unhelpful ?? [],
    },
    ...(plan.learningMoments?.length
      ? { learningMoments: plan.learningMoments }
      : {}),
  };
}

/**
 * Heads the brief every field prompt reads (the actor description), so each one knows this is
 * the plan the trainer approved and not a loose description to improve on.
 */
export const APPROVED_PLAN_HEADER =
  'APPROVED PLAN. The trainer approved this plan: follow it exactly. Keep the character, ' +
  'their name, age and gender, every moment and temptation, and the opening line as written; ' +
  'do not add, drop or soften any of them.';

/**
 * A new character's age and gender, read from the plan: required, so the persona is not left to
 * guess them. A library character brings its own, so nothing is asked of it.
 */
function newCharacterIdentity(
  sheet: Record<string, any>,
  brief: RoleplayInterviewBrief,
  errors: string[],
): { age?: number; gender?: RoleplayInterviewGender } {
  if (brief.client?.characterId) return {};
  const age = Number(sheet?.age);
  const gender = String(sheet?.gender ?? '')
    .trim()
    .toLowerCase()
    .replace(/^nonbinary$/, 'non-binary');
  const out: { age?: number; gender?: RoleplayInterviewGender } = {};
  if (Number.isInteger(age) && age >= 5 && age <= 110) out.age = age;
  else errors.push('characterSheet.age is required: a whole number of years');
  if ((ROLEPLAY_INTERVIEW_GENDERS as readonly string[]).includes(gender)) {
    out.gender = gender as RoleplayInterviewGender;
  } else {
    errors.push(
      `characterSheet.gender is required: one of ${ROLEPLAY_INTERVIEW_GENDERS.join(', ')}`,
    );
  }
  return out;
}

// ── Question cards (Course Copilot's normalisation) ─────────────────────────

const SELECT_KINDS = ['singleSelect', 'multiSelect', 'dropdown'];

export function buildQuestion(
  input: Record<string, any>,
): RoleplayInterviewQuestion {
  let kind = String(input?.kind ?? 'singleSelect');
  if (![...SELECT_KINDS, 'freeText'].includes(kind)) kind = 'singleSelect';
  const isSelect = SELECT_KINDS.includes(kind);
  // The language question may recommend several languages (all the ones the trainer named).
  const options = isSelect
    ? normaliseOptions(input?.options, input?.field === 'languageIds')
    : [];
  return {
    id: uuidv4(),
    prompt: String(input?.prompt ?? '').trim(),
    kind: (isSelect && !options.length
      ? 'freeText'
      : kind) as RoleplayInterviewQuestion['kind'],
    ...(input?.rationale ? { rationale: String(input.rationale) } : {}),
    ...(options.length ? { options } : {}),
    ...(isSelect &&
    options.length &&
    (QUESTION_BRIEF_FIELDS as readonly string[]).includes(String(input?.field))
      ? { field: input.field }
      : {}),
    // Every card takes a typed answer.
    allowCustom: true,
    ...(input?.allowNone ? { allowNone: true } : {}),
    ...(typeof input?.minSelections === 'number'
      ? { minSelections: input.minSelections }
      : {}),
    ...(typeof input?.maxSelections === 'number'
      ? { maxSelections: input.maxSelections }
      : {}),
  };
}

export function normaliseOptions(
  raw: unknown,
  manyRecommended = false,
): RoleplayInterviewQuestionOption[] {
  return normaliseAgentOptions(raw, {
    manyRecommended,
  }) as RoleplayInterviewQuestionOption[];
}

/**
 * One clear person per roleplay: "Anita / Adit" or "Anita or Adit" leaves the voice, the
 * pronouns and every generated field to guess. The name is kept; the error asks for one.
 */
function oneName(name: string, errors: string[]): string {
  if (name && /\s\/\s|\s+or\s+|\(.*(flexible|either).*\)/i.test(name)) {
    errors.push(
      `characterSheet.name "${name}" names more than one person: choose one name, one gender and one age`,
    );
  }
  return name;
}

// ── The character card ───────────────────────────────────────────────────────

export const CHARACTER_CARD = {
  prompt: 'Who should play the client?',
  browse: 'Browse the Character Library',
  browseDescription: 'Search every character in the library and pick one.',
  create: 'Create a new character',
  createDescription: 'Written for this roleplay, then saved to the library.',
};

/**
 * The character question, fixed in code: the closest library match (recommended when the search
 * recommended it), browsing the whole library, or a new character. Null without a match.
 */
export function characterChoiceQuestion(
  characters: { id: string; name: string; summary?: string }[],
  recommendedId: string | null,
  reason: string | null,
  options: { all?: boolean; prompt?: string } = {},
): RoleplayInterviewQuestion | null {
  const best =
    characters.find((c) => c.id === recommendedId) ?? characters[0] ?? null;
  if (!best) return null;
  const recommended = best.id === recommendedId;
  // A description search offers its closest match; a name several characters share offers each
  // of them (at most four; Browse reaches the rest).
  const shown = options.all
    ? [best, ...characters.filter((c) => c.id !== best.id)].slice(
        0,
        ROLEPLAY_INTERVIEW_QUESTION_LIMITS.maxOptions,
      )
    : [best];
  return buildQuestion({
    prompt: options.prompt ?? CHARACTER_CARD.prompt,
    kind: 'singleSelect',
    field: 'characterId',
    ...(recommended && reason ? { rationale: reason } : {}),
    options: [
      ...shown.map((c) => ({
        id: c.id,
        label: c.name,
        value: c.id,
        ...(c.summary ? { description: c.summary.slice(0, 200) } : {}),
        ...(recommended && c.id === best.id ? { recommended: true } : {}),
      })),
      ...CHARACTER_CARD_FIXED_OPTIONS,
    ],
  });
}

const CHARACTER_CARD_FIXED_OPTIONS = [
  {
    id: BROWSE_CHARACTER_VALUE,
    label: CHARACTER_CARD.browse,
    value: BROWSE_CHARACTER_VALUE,
    description: CHARACTER_CARD.browseDescription,
  },
  {
    id: NEW_CHARACTER_VALUE,
    label: CHARACTER_CARD.create,
    value: NEW_CHARACTER_VALUE,
    description: CHARACTER_CARD.createDescription,
  },
];

/**
 * A character question the agent wrote (several characters share a name, say) always offers
 * browsing the library and a new character too, last and once.
 */
export function withCharacterChoices(
  question: RoleplayInterviewQuestion,
): RoleplayInterviewQuestion {
  if (question.field !== 'characterId') return question;
  const isFixed = (o: RoleplayInterviewQuestionOption) =>
    o.value === BROWSE_CHARACTER_VALUE ||
    o.value === NEW_CHARACTER_VALUE ||
    o.id === BROWSE_CHARACTER_VALUE ||
    o.id === NEW_CHARACTER_VALUE ||
    // "Make a new 22-year-old student version": the fixed Create option says it once.
    /\b(create|make|write)\b[^.]{0,20}\bnew\b|\bnew\b[^.]{0,40}\b(character|client|version)\b/i.test(
      o.label.trim(),
    );
  // At most four characters: the rest are a Browse away.
  const picks = (question.options ?? [])
    .filter((o) => !isFixed(o))
    .slice(0, ROLEPLAY_INTERVIEW_QUESTION_LIMITS.maxOptions);
  return {
    ...question,
    kind: 'singleSelect',
    options: [...picks, ...CHARACTER_CARD_FIXED_OPTIONS],
  };
}

// ── The competency card ──────────────────────────────────────────────────────

export const COMPETENCY_CARD = {
  browse: 'Browse the competency library',
  browseDescription:
    'Every competency, by cluster, with its helpful and unhelpful behaviours.',
  create: 'Create a new competency',
  createDescription:
    'Opens the Competencies page; come back and browse to pick it.',
};

const COMPETENCY_CARD_FIXED_OPTIONS = [
  {
    id: BROWSE_COMPETENCY_VALUE,
    label: COMPETENCY_CARD.browse,
    value: BROWSE_COMPETENCY_VALUE,
    description: COMPETENCY_CARD.browseDescription,
  },
  {
    id: CREATE_COMPETENCY_VALUE,
    label: COMPETENCY_CARD.create,
    value: CREATE_COMPETENCY_VALUE,
    description: COMPETENCY_CARD.createDescription,
  },
];

/**
 * The competency question, whatever the agent wrote: its competencies (the closest one
 * recommended: the agent's pick, or its first), then browsing the library and creating one, last
 * and once. Always a multi-select: a roleplay can practise more than one competency (trainers
 * asked to tick two), and the brief takes up to `maxCompetencies`.
 */
export function withCompetencyChoices(
  question: RoleplayInterviewQuestion,
): RoleplayInterviewQuestion {
  if (question.field !== 'competencyIds') return question;
  const fixed = new Set<string>([
    BROWSE_COMPETENCY_VALUE,
    CREATE_COMPETENCY_VALUE,
  ]);
  const picks = (question.options ?? [])
    .filter(
      (o) =>
        !fixed.has(String(o.value)) &&
        !fixed.has(o.id) &&
        !/^(browse|create)\b.*competenc/i.test(o.label.trim()),
    )
    .slice(0, ROLEPLAY_INTERVIEW_QUESTION_LIMITS.maxOptions);
  if (picks.length && !picks.some((o) => o.recommended)) {
    picks[0] = { ...picks[0], recommended: true };
  }
  return {
    ...question,
    kind: 'multiSelect',
    minSelections: 1,
    maxSelections: ROLEPLAY_INTERVIEW_BRIEF_LIMITS.maxCompetencies,
    options: [...picks, ...COMPETENCY_CARD_FIXED_OPTIONS],
  };
}

/** A learning moment's opening, at most: the role instruction lists all of them whole. */
export const MOMENT_OPENING_MAX_CHARS = 110;

/**
 * A plan's moments as the role instruction lists them. A learning moment carries its state and the
 * unhelpful response it invites, so the character knows when to bring it in and what it tests;
 * plans made before learning moments keep their two lists.
 */
export function momentLines(plan: RoleplayInterviewPlan): {
  moments: string[];
  temptations: string[];
} {
  if (plan.learningMoments?.length) {
    return {
      moments: plan.learningMoments.map(
        (m) =>
          `${m.opening} (bring it in once you are "${m.state}"; it tempts the helper to ${m.temptation.replace(/^to\s+/i, '')}, and calls for ${m.targetBehaviour})`,
      ),
      temptations: [],
    };
  }
  return { moments: plan.moments, temptations: plan.temptations ?? [] };
}

// ── Mode, difficulty and duration cards (Ankita, "Roleplay Brief and Plan") ──

const FIXED_CARD_OPTIONS: Partial<
  Record<string, { label: string; value: string; description: string }[]>
> = {
  mode: [
    {
      label: 'Learning',
      value: 'learning',
      description:
        'A first try: reminders, the state shown, an AI guide and a debrief.',
    },
    {
      label: 'Practice',
      value: 'practice',
      description:
        'Repetition towards independence: fewer supports, a debrief.',
    },
    {
      label: 'Assessment',
      value: 'performance',
      description: 'On their own: no supports, no debrief.',
    },
  ],
  difficulty: [
    {
      label: 'Beginner',
      value: 'EASY',
      description:
        'Clear openings and mild temptations; the client warms quickly.',
    },
    {
      label: 'Intermediate',
      value: 'MEDIUM',
      description: 'Subtler openings and stronger temptations.',
    },
    {
      label: 'Advanced',
      value: 'HARD',
      description: 'Ambiguous openings, strong temptations, competing demands.',
    },
  ],
  lengthMinutes: [
    {
      label: 'Brief (2-5 min)',
      value: '5',
      description: 'One focused concern.',
    },
    {
      label: 'Short (5-10 min)',
      value: '10',
      description: 'A concern with some depth.',
    },
    {
      label: 'Medium (10-15 min)',
      value: '15',
      description: 'Room for several moments.',
    },
    {
      label: 'Extended (15-25 min)',
      value: '20',
      description: "Can carry a second layer, such as a family member's view.",
    },
  ],
};

/**
 * The mode, difficulty and duration questions always offer Ankita's options, whatever the agent
 * wrote; the agent's recommendation is kept when it names one of them.
 */
export function withFixedChoices(
  question: RoleplayInterviewQuestion,
): RoleplayInterviewQuestion {
  const fixed = question.field ? FIXED_CARD_OPTIONS[question.field] : undefined;
  if (!fixed) return question;
  const recommendedValue = (question.options ?? []).find(
    (o) => o.recommended,
  )?.value;
  const recommended =
    question.field === 'lengthMinutes' && recommendedValue
      ? (() => {
          const band = durationBand(Number(recommendedValue));
          return band
            ? fixed[['brief', 'short', 'medium', 'extended'].indexOf(band)]
                ?.value
            : undefined;
        })()
      : question.field === 'difficulty' && recommendedValue
        ? ((
            {
              BEGINNER: 'EASY',
              INTERMEDIATE: 'MEDIUM',
              ADVANCED: 'HARD',
            } as Record<string, string>
          )[recommendedValue.toUpperCase()] ?? recommendedValue.toUpperCase())
        : recommendedValue;
  return {
    ...question,
    kind: 'singleSelect',
    options: fixed.map((o) => ({
      id: o.value,
      label: o.label,
      value: o.value,
      description: o.description,
      ...(o.value === recommended ? { recommended: true } : {}),
    })),
  };
}
