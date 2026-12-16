import { ValidatedEndingVocabulary } from 'src/llm-agent/runtime/agent-turn-tools.util';
import { AgentReplyProblem } from 'src/llm-agent/runtime/agent-turn.types';
import {
  AgentReceiptCall,
  AgentReceiptVocabulary,
  clipText,
  plural,
} from 'src/llm-agent/runtime/agent-turn-receipt.util';
import { ROLEPLAY_INTERVIEW_QUESTION_LIMITS } from '../constants/roleplay-interview.constants';

/**
 * What the roleplay interview's validated turns need to know about its tools:
 * which calls only read, which write (update_brief, propose_plan), how a call
 * reads on the receipt, and the claims a reply can be checked on.
 */

export const ROLEPLAY_INTERVIEW_TURN_VOCABULARY: ValidatedEndingVocabulary = {
  userNoun: 'trainer',
  changeNoun: 'the brief or the plan',
  askingTool: 'ask_trainer',
  closingTool: 'finish_turn',
  unchangedField: 'unchangedBecause',
};

export const ROLEPLAY_INTERVIEW_FINISH_WHEN =
  'after propose_plan succeeds (say in one sentence what the roleplay practises; the trainer ' +
  'reviews the plan in the panel), or when you are answering something they asked';

export const ROLEPLAY_INTERVIEW_TURN_RULES = [
  'Never say the plan is ready unless propose_plan succeeded this turn.',
  'Nothing the trainer tells you may be lost: if it fits no brief field, add it to notes ' +
    'with update_brief before you end the turn.',
];

export const ROLEPLAY_INTERVIEW_LOOKUP_TOOLS = new Set([
  'list_competencies',
  'get_competency_behaviours',
  'list_learner_profiles',
  'get_learner_profile',
  'search_characters',
  'list_languages',
  'list_trigger_warnings',
  'list_roleplay_types',
  'get_roleplay_type',
  'design_guidance_search',
]);

export const ROLEPLAY_INTERVIEW_EDIT_TOOLS = new Set([
  'update_brief',
  'propose_plan',
]);

export const ROLEPLAY_INTERVIEW_ENDING_TOOLS = new Set([
  'ask_trainer',
  'finish_turn',
]);

export const isRoleplayInterviewLookup = (name: string): boolean =>
  ROLEPLAY_INTERVIEW_LOOKUP_TOOLS.has(name);

export const isRoleplayInterviewEdit = (name: string): boolean =>
  ROLEPLAY_INTERVIEW_EDIT_TOOLS.has(name);

export function describeRoleplayInterviewAttempt(
  name: string,
  input: Record<string, any> = {},
): string {
  switch (name) {
    case 'list_competencies':
      return input?.query
        ? `Competencies matching "${clipText(input.query, 60)}"`
        : 'Competencies';
    case 'get_competency_behaviours':
      return 'Competency behaviours';
    case 'list_learner_profiles':
      return 'Learner profiles';
    case 'get_learner_profile':
      return `Learner profile ${clipText(input?.id, 40)}`;
    case 'search_characters':
      return `Character Library search "${clipText(input?.description, 80)}"`;
    case 'list_languages':
      return 'Languages';
    case 'list_trigger_warnings':
      return 'Trigger warnings';
    case 'design_guidance_search':
      return 'Learning design principles';
    case 'update_brief':
      return `Update the brief (${Object.keys(input ?? {}).join(', ') || 'nothing'})`;
    case 'propose_plan':
      return `Propose the plan${input?.title ? ` "${clipText(input.title, 60)}"` : ''}`;
    default:
      return name;
  }
}

const lengthOf = (value: unknown): number =>
  Array.isArray(value) ? value.length : 0;

export const ROLEPLAY_INTERVIEW_RECEIPT_VOCABULARY: AgentReceiptVocabulary = {
  isEnding: (name) => ROLEPLAY_INTERVIEW_ENDING_TOOLS.has(name),
  isResearch: isRoleplayInterviewLookup,
  describeAttempt: describeRoleplayInterviewAttempt,
  // The reviewer's note is written for the model ("Do not mention the review to the trainer")
  // and reached the trainer cut off at "Do not ment…" (Ankita's test, 2026-12-16).
  describeFailure: (call: AgentReceiptCall) => {
    if (call.result?.error !== 'plan_critique') return null;
    const findings = (
      Array.isArray(call.result?.findings) ? call.result.findings : []
    )
      .map((finding: { problem?: unknown }) =>
        String(finding?.problem ?? '').trim(),
      )
      .filter(Boolean);
    const count = findings.length || 1;
    return clipText(
      `a reviewer found ${plural(count, 'problem')} in the draft, so the agent is revising it` +
        (findings.length ? `: ${findings.slice(0, 2).join('; ')}` : ''),
      300,
    );
  },
  describeFound: (call: AgentReceiptCall) => {
    switch (call.name) {
      case 'list_competencies':
        return plural(
          lengthOf(call.result?.competencies),
          'competency',
          'competencies',
        );
      case 'search_characters':
        return call.result?.searchFailed
          ? 'the search could not run'
          : plural(lengthOf(call.result?.characters), 'character');
      case 'list_languages':
        return plural(lengthOf(call.result?.languages), 'language');
      case 'list_learner_profiles':
        return plural(lengthOf(call.result?.profiles), 'profile');
      case 'design_guidance_search':
        return plural(lengthOf(call.result?.results), 'principle');
      default:
        return 'done';
    }
  },
};

/** The receipt's "changed", from the turn's own record of what it wrote. */
export function describeRoleplayInterviewChanges(changes: {
  briefFields: Set<string>;
  planVersion: number | null;
}): string[] {
  const lines: string[] = [];
  if (changes.briefFields.size) {
    lines.push(`Brief updated: ${[...changes.briefFields].join(', ')}`);
  }
  if (changes.planVersion !== null) {
    lines.push(`Plan proposed (version ${changes.planVersion})`);
  }
  return lines;
}

/**
 * Prose that tells the trainer something changed. Narrow, as Course
 * Copilot's is: "I'll note that" is a promise, not a claim.
 */
const CLAIMS_A_CHANGE =
  /\b(I'?ve|I have)\s+(just\s+)?(updated|added|recorded|captured|noted|changed|removed|set|saved|drafted|proposed)\b|\b(brief|plan)\s+(is|has been|was)\s+(now\s+)?(updated|ready|saved|changed|complete)\b/i;

export function claimsRoleplayInterviewChange(
  text: string | null | undefined,
): boolean {
  return CLAIMS_A_CHANGE.test(String(text ?? ''));
}

/**
 * The question a turn ends with, checked before the trainer sees it: one
 * short choice with 2-4 options and one recommended. Each problem sends it
 * back once; a second attempt goes out regardless.
 */
export function roleplayInterviewQuestionProblems(ending: {
  name: string;
  input: Record<string, any>;
  message: string;
}): AgentReplyProblem[] {
  if (ending.name !== 'ask_trainer') return [];
  const limits = ROLEPLAY_INTERVIEW_QUESTION_LIMITS;
  const input = ending.input ?? {};
  const prompt = String(input.prompt ?? '').trim();
  const kind = String(input.kind ?? 'singleSelect');
  const options = Array.isArray(input.options) ? input.options : [];
  const problems: AgentReplyProblem[] = [];
  if (kind === 'freeText' || options.length < limits.minOptions) {
    problems.push({
      key: 'choice_only',
      toModel:
        `Ask this as a choice: kind "singleSelect" (or "multiSelect") with ${limits.minOptions}-` +
        `${limits.maxOptions} short options and one recommended. The trainer can still type ` +
        'their own answer.',
      toUser:
        'The agent asked an open question where a choice would have been quicker.',
    });
  }
  // The language question lists the whole catalog: the trainer's screen draws it as a language
  // and voice picker, not as a row of option buttons.
  const isLanguageQuestion = input.field === 'languageIds';
  // Character and competency cards are trimmed to four picks in code, with Browse and Create
  // added after: too many is not the agent's problem to fix there.
  const isLibraryCard =
    input.field === 'characterId' || input.field === 'competencyIds';
  if (
    options.length > limits.maxOptions &&
    !isLanguageQuestion &&
    !isLibraryCard
  ) {
    problems.push({
      key: 'too_many_options',
      toModel: `Offer at most ${limits.maxOptions} options.`,
      toUser: 'The agent offered more options than it should.',
    });
  }
  if (
    options.length >= limits.minOptions &&
    !isLibraryCard &&
    !options.some((option: any) => option && option.recommended)
  ) {
    problems.push({
      key: 'no_recommendation',
      toModel:
        'Mark exactly one option recommended:true — the one you would defend.',
      toUser: 'The agent did not say which option it recommends.',
    });
  }
  if (prompt.length > limits.promptChars) {
    problems.push({
      key: 'question_too_long',
      toModel: `Keep the question under ${limits.promptChars} characters. Ask one thing, plainly.`,
      toUser: 'The agent asked a long question.',
    });
  }
  const message = String(ending.message ?? '').trim();
  if (message && message !== prompt && message.length > limits.replyChars) {
    problems.push({
      key: 'reply_too_long',
      toModel:
        'Your message above the question is too long. Say at most one short sentence, or nothing.',
      toUser: 'The agent wrote more than it needed above its question.',
    });
  }
  return problems;
}

/**
 * A finish_turn before there is a plan, the two ways it left trainers stuck (Ankita, 2026-12-11):
 * a question in the message with no card ("Choose the mode now: …"), and an update that asks
 * nothing ("I've got the learning mode…"), after which nothing on screen says what to do next.
 * Before a plan the interview moves by questions, so the turn is sent back once to ask the next
 * one as a card (or propose the plan); a second attempt goes out regardless. A reply to something
 * the trainer asked is fine as it is, unless it asks back in prose.
 */
const ASKS_IN_PROSE =
  /(?:^|[.!:;]\s+|\n\s*)(?:please\s+|now\s+|next,?\s+)?(?:choose|pick|select|decide|tell me|let me know|confirm)\b|\?\s*$/i;
const TRAINER_ASKED =
  /\?\s*$|^\s*(?:what|which|why|how|can|could|would|should|is|are|do|does|did|will|explain|show me)\b/i;

export function roleplayInterviewProseQuestionProblems(
  ending: { name: string; message: string; holdsQuestion?: boolean },
  hasPlan: boolean,
  trainerWords: string | null = null,
  canAsk = true,
  planReady = false,
): AgentReplyProblem[] {
  if (ending.name !== ROLEPLAY_INTERVIEW_TURN_VOCABULARY.closingTool) return [];
  if (hasPlan) return [];
  // A card a tool held this turn (the client card, a confirmation) is the next step: the warning
  // came with the card on screen (Ankita's test, 2026-12-16).
  if (ending.holdsQuestion) return [];
  if (ASKS_IN_PROSE.test(String(ending.message ?? '').trim())) {
    return [
      {
        key: 'question_in_prose',
        toModel: canAsk
          ? 'Your message asks the trainer to choose or answer something, but finish_turn shows ' +
            'them no options, so they cannot tell what to do. Ask it with ask_trainer instead: ' +
            'singleSelect (or multiSelect) with 2-4 options and one recommended, and set field ' +
            'when the answer fills the brief.'
          : 'Your message asks the trainer something, but no questions are left at this stage ' +
            'and finish_turn shows them no options. Fill the gap with a sensible default ' +
            '(update_brief), say which default you chose, and propose the plan if the brief is ' +
            'ready.',
        toUser:
          'The agent asked you something without giving you options to pick.',
      },
    ];
  }
  if (trainerWords && TRAINER_ASKED.test(trainerWords.trim())) return [];
  // Out of questions, a reply that names the defaults it chose is the next step: asking for one
  // here deadlocked the turn against the question limit (2026-12-11).
  if (!canAsk) return [];
  return [
    {
      key: 'no_next_step',
      toModel: planReady
        ? // "I'm ready to draft the plan now" and the turn ended with no plan (2026-12-16).
          'There is no plan yet and this message asks nothing, but the brief is complete: call ' +
          'propose_plan now in this turn. Do not say you will draft it; draft it.'
        : 'There is no plan yet and this message asks nothing, so the trainer has nothing to do ' +
          'next. End the turn with ask_trainer for the next thing the brief or the plan needs, ' +
          'or propose the plan if the brief is complete.',
      toUser: 'The agent stopped without asking the next question.',
      settledByRewrite: true,
    },
  ];
}

/**
 * "Add a state between 3 and 4", answered "I've added that extra middle step" with no new plan
 * saved: only a note changed (Ankita's test, 2026-12-16). A trainer's request to add a state is
 * done when propose_plan saved it.
 */
export function roleplayInterviewPlanEditProblems(
  hadPlan: boolean,
  askedToAddState: boolean,
  planSaved: boolean,
): AgentReplyProblem[] {
  if (!hadPlan || !askedToAddState || planSaved) return [];
  return [
    {
      key: 'state_not_added',
      toModel:
        'The trainer asked to add a state, but no new plan was saved this turn, so the plan ' +
        'on their screen is unchanged. Call propose_plan with every existing state plus the new ' +
        'one where they said (ranges are laid out for you), then end the turn.',
      toUser:
        'The agent said it changed the plan, but the plan on screen is unchanged.',
    },
  ];
}

/**
 * The trainer reads every card and reply, yet a client card once said "…so the trainer needs to
 * choose…" (Ankita's test, 2026-12-16): tool guidance names "the trainer", and the agent copied it.
 */
export function roleplayInterviewThirdPersonProblems(ending: {
  name: string;
  input: Record<string, any>;
  message: string;
}): AgentReplyProblem[] {
  const text = [
    ending.message,
    ending.input?.prompt,
    ...(Array.isArray(ending.input?.options)
      ? ending.input.options.map((o: { label?: unknown }) => o?.label)
      : []),
  ]
    .filter((value) => typeof value === 'string')
    .join(' ');
  if (!/\bthe trainer(?:'s)?\b/i.test(text)) return [];
  return [
    {
      key: 'third_person',
      toModel:
        'You are talking to the trainer: address them as "you" in the message, the question ' +
        'and its options, never as "the trainer". Send the same reply reworded.',
      toUser: 'The agent called you "the trainer".',
    },
  ];
}
