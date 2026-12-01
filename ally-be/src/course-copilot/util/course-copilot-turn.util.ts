import { ValidatedEndingVocabulary } from 'src/llm-agent/runtime/agent-turn-tools.util';
import { AgentReplyProblem } from 'src/llm-agent/runtime/agent-turn.types';
import { COURSE_COPILOT_QUESTION_LIMITS } from '../constants/course-copilot.constants';
import {
  AgentReceiptCall,
  AgentReceiptVocabulary,
  clipText,
  plural,
} from 'src/llm-agent/runtime/agent-turn-receipt.util';

/**
 * What Course Copilot's validated turns need to know about its own tools and
 * state: which calls only read, how a call reads on the receipt, what "the
 * turn changed something" means, and the claims a reply can be checked on.
 */

export const COURSE_COPILOT_TURN_VOCABULARY: ValidatedEndingVocabulary = {
  userNoun: 'trainer',
  changeNoun: 'the brief, the blueprint or the course',
  askingTool: 'ask_trainer',
  closingTool: 'finish_turn',
  unchangedField: 'unchangedBecause',
};

/** When the closing tool is the right ending, for its description. */
export const COURSE_COPILOT_FINISH_WHEN =
  'after a change the trainer asked for, after a tool put something in front of them ' +
  '(a blueprint to review, a confirmation), or when you are answering their question';

/** Course Copilot's own lines in the turn protocol. */
export const COURSE_COPILOT_TURN_RULES = [
  'After `propose_blueprint` succeeds, say in one or two sentences what shape you chose and ' +
    'why, and any problem the trainer must fix — not the item list; they can see it.',
  'Nothing the trainer tells you may be lost: if it fits no brief field, add it to /notes ' +
    'before you end the turn.',
];

/** Calls that only read. Everything else that is not a turn-ending call changes something. */
export const COURSE_COPILOT_LOOKUP_TOOLS = new Set([
  'list_competencies',
  'get_competency_behaviours',
  'get_languages',
  'get_trigger_warnings',
  'list_cover_images',
  'search_library',
  'list_learner_profiles',
  'get_learner_profile',
  'list_example_courses',
  'get_example_course',
  'get_learner_results',
  'design_guidance_search',
  'design_guidance_get',
  'get_course_outline',
  'get_item',
  'list_organisations',
]);

export const COURSE_COPILOT_ENDING_TOOLS = new Set([
  'ask_trainer',
  'finish_turn',
]);

export const isCourseCopilotLookup = (name: string): boolean =>
  COURSE_COPILOT_LOOKUP_TOOLS.has(name);

export const isCourseCopilotEdit = (name: string): boolean =>
  !COURSE_COPILOT_LOOKUP_TOOLS.has(name) &&
  !COURSE_COPILOT_ENDING_TOOLS.has(name);

const quoted = (value: unknown): string => `"${clipText(value, 80)}"`;

const humanise = (name: string): string => {
  const words = name.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** What a call set out to do, in the trainer's terms. */
export function describeCourseCopilotAttempt(
  name: string,
  input: Record<string, any> = {},
): string {
  switch (name) {
    case 'search_library':
      return `Library search ${quoted(input?.query)}${input?.kind ? ` (${input.kind})` : ''}`;
    case 'design_guidance_search':
      return `Design guidance search ${quoted(
        Array.isArray(input?.queries) ? input.queries[0] : input?.query,
      )}`;
    case 'design_guidance_get':
      return 'Read design guidance';
    case 'list_competencies':
      return `Competencies${input?.query ? ` ${quoted(input.query)}` : ''}`;
    case 'get_competency_behaviours':
      return 'Competency behaviours';
    case 'get_languages':
      return 'Languages';
    case 'get_trigger_warnings':
      return 'Trigger warnings';
    case 'list_cover_images':
      return 'Cover library';
    case 'get_course_outline':
      return 'Course outline';
    case 'get_item':
      return `Item ${input?.itemId ?? input?.id ?? '?'}`;
    case 'list_organisations':
      return 'Organisations';
    case 'update_brief':
      return 'Brief edit';
    case 'update_blueprint':
      return 'Blueprint edit';
    case 'propose_blueprint':
      return 'Blueprint proposal';
    case 'publish_course':
      return 'Publish the course';
    case 'duplicate_course':
      return 'Duplicate the course';
    default:
      return humanise(name);
  }
}

/** The principles a design_guidance_get answer carried: code and statement. */
const principlesRead = (items: unknown): string[] =>
  (Array.isArray(items) ? items : [])
    .filter((item) => item && typeof item === 'object' && item.code)
    .map((item: any) =>
      clipText(`${item.code} ${String(item.statement ?? '')}`.trim(), 80),
    );

const lengthOf = (value: unknown): number =>
  Array.isArray(value) ? value.length : 0;

export const COURSE_COPILOT_RECEIPT_VOCABULARY: AgentReceiptVocabulary = {
  isEnding: (name) => COURSE_COPILOT_ENDING_TOOLS.has(name),
  isResearch: isCourseCopilotLookup,
  describeAttempt: describeCourseCopilotAttempt,
  describeRead: (call: AgentReceiptCall) => {
    if (call.name === 'design_guidance_get') {
      const read = principlesRead(call.result?.items);
      return read.length
        ? read.map((line) => `Principle: ${line}`)
        : ['Design guidance'];
    }
    if (call.name === 'get_item') {
      const title = call.result?.item?.title ?? call.result?.title;
      return [
        title
          ? `Item ${quoted(title)}`
          : describeCourseCopilotAttempt(call.name, call.input),
      ];
    }
    if (call.name === 'get_course_outline') return ['Course outline'];
    return null;
  },
  describeFound: (call: AgentReceiptCall) => {
    const result = call.result ?? {};
    switch (call.name) {
      case 'search_library':
        return plural(lengthOf(result.hits), 'match', 'matches');
      case 'design_guidance_search':
        return plural(lengthOf(result.results), 'principle');
      case 'list_competencies':
        return plural(
          lengthOf(result.competencies),
          'competency',
          'competencies',
        );
      case 'get_languages':
        return plural(lengthOf(result.languages), 'language');
      case 'list_cover_images':
        return plural(lengthOf(result.images), 'image');
      case 'list_organisations':
        return plural(
          lengthOf(result.organisations ?? result.tenants),
          'organisation',
        );
      default:
        return 'done';
    }
  },
};

/** Brief fields as the trainer would name them. */
const BRIEF_LABELS: Record<string, string> = {
  seed: 'purpose',
  audience: 'audience',
  outcomes: 'outcomes',
  competencyIds: 'competencies',
  competencyNames: 'competencies',
  learnerProfileId: 'learner profile',
  behaviours: 'behaviours',
  skillTargets: 'skill targets',
  rubric: 'rubric',
  assessment: 'assessment',
  shape: 'shape',
  practice: 'practice',
  look: 'look',
  videoUrls: 'videos',
  notes: 'notes',
};

/** The course state a turn can change, as the turn found it and left it. */
export interface CourseCopilotTurnSnapshot {
  brief: Record<string, any> | null | undefined;
  blueprintVersion: number | null | undefined;
  status: string;
}

/**
 * What moved this turn: brief fields by name, the blueprint by version, and
 * the course by the change log's own lines (each edit tool writes one, and
 * pushes it to the pane as `course_patch`). `queued` are background jobs a
 * tool started — a cover image, a roleplay.
 */
export function describeCourseCopilotChanges(input: {
  before: CourseCopilotTurnSnapshot;
  after: CourseCopilotTurnSnapshot;
  coursePatches: string[];
  queued: string[];
  /** What the planner had, appended to the blueprint line ("planned with example course …"). */
  blueprintPlanning?: string | null;
}): string[] {
  const { before, after } = input;
  const lines: string[] = [];

  const from = before.brief ?? {};
  const to = after.brief ?? {};
  const keys = new Set([...Object.keys(from), ...Object.keys(to)]);
  const changedFields = [
    ...new Set(
      [...keys]
        .filter((key) => JSON.stringify(from[key]) !== JSON.stringify(to[key]))
        .map((key) => BRIEF_LABELS[key] ?? key),
    ),
  ];
  if (changedFields.length) lines.push(`Brief: ${changedFields.join(', ')}`);

  const wasVersion = before.blueprintVersion ?? null;
  const nowVersion = after.blueprintVersion ?? null;
  if (nowVersion !== wasVersion && nowVersion !== null) {
    const planning = input.blueprintPlanning
      ? ` · ${input.blueprintPlanning}`
      : '';
    lines.push(
      (wasVersion === null || wasVersion === 0
        ? `Blueprint drafted (v${nowVersion})`
        : `Blueprint v${wasVersion} → v${nowVersion}`) + planning,
    );
  }

  lines.push(...input.coursePatches.map((summary) => `Course: ${summary}`));
  lines.push(...input.queued);
  return [...new Set(lines.filter(Boolean))];
}

/**
 * Prose that tells the trainer something changed. Deliberately narrow, as
 * Builder's is: "I'll add" is a promise, and a check that fired on ordinary
 * sentences would teach the model to write around it.
 */
const CLAIMS_A_COURSE_CHANGE =
  /\b(I'?ve|I have|I)\s+(just\s+)?(updated|revised|added|amended|rewritten|rewrote|recorded|captured|noted|changed|removed|deleted|renamed|moved|reordered|replaced|regenerated|published|created|drafted|swapped|saved|tightened|shortened)\b|\b(brief|blueprint|course|section|item|quiz|article|journal|cover)\s+(is|has been|was|now)\s+(updated|revised|changed|published|renamed|removed|added|saved)\b/i;

export function claimsCourseChange(text: string | null | undefined): boolean {
  return CLAIMS_A_COURSE_CHANGE.test(String(text ?? ''));
}

/** Prose that tells the trainer the brief is ready for planning. */
const CLAIMS_BRIEF_READY =
  /\b(brief is (now )?(ready|complete)|ready (for|to (draft|plan|propose)) (the|a) blueprint)\b/i;

const NOT_A_CLAIM =
  /(?:\b(?:not|never|almost|nearly|once|until|when|before|after|if|close to)|n['’]t)\s+(?:yet\s+)?(?:\w+\s+){0,2}$/i;

export function claimsBriefReady(text: string | null | undefined): boolean {
  const value = String(text ?? '');
  const match = CLAIMS_BRIEF_READY.exec(value);
  if (!match) return false;
  const before = value.slice(Math.max(0, match.index - 30), match.index);
  return !NOT_A_CLAIM.test(before);
}

/**
 * Prose that tells the trainer the build is under way. Only the Approve button in the plan
 * panel starts a build; the model has no tool for it, so while the plan awaits approval any
 * such claim is untrue (a trainer was told "Building the course draft now" and nothing ran).
 */
const CLAIMS_BUILD_STARTED =
  /\b(building (the|your) (course|draft)|started (the )?build(ing)?|(the )?build (has )?(started|begun|is (now )?(running|under ?way))|creating (the|your) (course )?draft now|i(?:['’]ll| will| am|['’]m) (now )?(build|create)(ing)? (the|your) (course|draft))\b/i;

export function claimsBuildStarted(text: string | null | undefined): boolean {
  const value = String(text ?? '');
  const match = CLAIMS_BUILD_STARTED.exec(value);
  if (!match) return false;
  const before = value.slice(Math.max(0, match.index - 30), match.index);
  // "Once you approve, I will build the course" is a condition, not a claim.
  const sentence =
    value
      .slice(0, match.index)
      .split(/[.!?\n]/)
      .pop() ?? '';
  return !NOT_A_CLAIM.test(before) && !BUILD_CONDITION.test(sentence);
}

const BUILD_CONDITION = /\b(once|when|after|if|as soon as|until)\b/i;

/**
 * A reply that says a question is coming. Ending the turn with one instead of asking leaves the
 * trainer with nothing to answer: "Next question will set the terminal outcome." with no card.
 */
const PROMISES_QUESTION =
  /\b(next question|my next question|i(?:['’]ll| will) (?:now )?ask|let me ask|i(?:['’]ll| will) (?:then )?follow up with a question|(?:i(?:['’]ll| will)|let me) (?:now )?(?:check|confirm) with you)\b/i;

export function promisesQuestion(text: string | null | undefined): boolean {
  const value = String(text ?? '');
  const match = PROMISES_QUESTION.exec(value);
  if (!match) return false;
  const sentence =
    value
      .slice(0, match.index)
      .split(/[.!?\n]/)
      .pop() ?? '';
  // "If you'd like, I'll ask about…" is an offer, not a promise of a card now.
  return !/\b(if|once|when|after)\b/i.test(sentence);
}

/**
 * What a free-text question may ask for: something only the trainer can type (a link, a name,
 * a number, their own wording). Everything else is a choice.
 */
const FREE_TEXT_ALLOWED =
  /\b(link|url|youtube|video|name|title|number|how many|email|phone|wording|paste|type)\b/i;

const optionText = (option: unknown): string =>
  option && typeof option === 'object'
    ? [(option as any).label, (option as any).description]
        .filter((part) => typeof part === 'string')
        .join(' ')
    : String(option ?? '');

const WORK_WORD =
  /\b(draft|build|built|blueprint|interview|produce|turnaround)/i;
const HOURS_OR_DAYS =
  /\b\d+(?:\s*(?:-|–|to)\s*\d+)?\s*(?:hours?|hrs?|days?|weeks?)\b/i;

/**
 * A promise about how long Copilot's own work takes ("I build a draft in 1-2 hours", "a blueprint
 * in 1-2 days"). The model invented these on a trainer's "how long does this take?"; the real
 * answer is minutes. A course's own length or schedule ("spread over 3 days") is not a promise
 * about the work, so a time alone is not enough: it must sit beside a word about the work.
 */
export function promisesBuildTime(text: string | null | undefined): boolean {
  const value = String(text ?? '');
  return HOURS_OR_DAYS.test(value) && WORK_WORD.test(value);
}

/**
 * Course Pilot's choice-only steps, checked on the question a turn ends with (ask_trainer)
 * before the trainer sees it. Each problem sends the question back once; a second attempt goes
 * out whatever it looks like, so a stubborn model can never stall the interview.
 */
export function courseCopilotQuestionProblems(ending: {
  name: string;
  input: Record<string, any>;
  message: string;
}): AgentReplyProblem[] {
  if (ending.name !== 'ask_trainer') return [];
  const limits = COURSE_COPILOT_QUESTION_LIMITS;
  const input = ending.input ?? {};
  const prompt = String(input.prompt ?? '').trim();
  const kind = String(input.kind ?? 'freeText');
  const options = Array.isArray(input.options) ? input.options : [];
  const problems: AgentReplyProblem[] = [];

  if (
    (kind === 'freeText' || options.length < limits.minOptions) &&
    !FREE_TEXT_ALLOWED.test(prompt)
  ) {
    problems.push({
      key: 'choice_only',
      toModel:
        `Ask this as a choice: kind "singleSelect" (or "multiSelect") with ${limits.minOptions}-` +
        `${limits.maxOptions} short options and one recommended. The trainer can still type ` +
        'their own answer. Free text is only for a link, a name, a number or their own wording.',
      toUser:
        'Course Copilot asked an open question where a choice would have been quicker.',
    });
  }
  if (options.length > limits.maxOptions) {
    problems.push({
      key: 'too_many_options',
      toModel: `Offer at most ${limits.maxOptions} options — keep the ${limits.maxOptions} that matter most.`,
      toUser: 'Course Copilot offered more options than fit on one screen.',
    });
  }
  if (prompt.length > limits.promptChars) {
    problems.push({
      key: 'question_too_long',
      toModel:
        `The question is ${prompt.length} characters; keep it under ${limits.promptChars}. ` +
        'Ask one thing, plainly. Put any reason in the rationale, in one sentence.',
      toUser: 'Course Copilot asked a long question.',
    });
  }
  const promised = [prompt, ...options.map(optionText)].find(promisesBuildTime);
  if (promised) {
    problems.push({
      key: 'invented_timing',
      toModel:
        `"${promised.slice(0, 120)}" promises how long the work takes. Course Copilot has no such ` +
        'timings: the interview is about ten short questions and a plan takes about a minute. ' +
        'Remove every time estimate for drafting, building or the interview, and do not offer ' +
        'ways of working the product does not have.',
      toUser: 'Course Copilot offered time estimates it cannot keep.',
    });
  }
  const message = String(ending.message ?? '').trim();
  if (message && message !== prompt && message.length > limits.replyChars) {
    problems.push({
      key: 'reply_too_long',
      toModel:
        `Your message above the question is ${message.length} characters. Say at most one short ` +
        "sentence, or nothing — don't describe what you looked up or which brief fields are empty.",
      toUser: 'Course Copilot wrote more than it needed above its question.',
    });
  }
  return problems;
}

/**
 * Brief field paths a reply names ("/audience/who"). A trainer should never see one, and a path
 * the reply claims to have recorded must actually be in the brief: a turn said "I recorded your
 * wording in /audience/who" having saved only /seed.
 */
const BRIEF_PATH =
  /(?:^|[\s'"(`])(\/(?:seed|audience|learnerProfileId|outcomes|competencyIds|skillTargets|assessment|shape|look|notes)(?:\/[A-Za-z0-9_-]+)*)/g;

/** Brief field names a trainer should never read ("learnerProfileId", "durationMinutes"). */
const BRIEF_FIELD_NAME =
  /\b(learnerProfileId|learnerProfileName|competencyIds|skillTargets|durationMinutes|languageIds|terminalOutcome|enablingOutcomes|confirmedBriefHash)\b/g;

export function briefPathsIn(text: string | null | undefined): string[] {
  return [...String(text ?? '').matchAll(BRIEF_PATH)].map((m) => m[1]);
}

export function briefFieldNamesIn(text: string | null | undefined): string[] {
  return [
    ...new Set(
      [...String(text ?? '').matchAll(BRIEF_FIELD_NAME)].map((m) => m[1]),
    ),
  ];
}

/** The value at a JSON-pointer-like path in the brief, or undefined. */
export function briefValueAt(brief: unknown, path: string): unknown {
  let node: any = brief;
  for (const key of path.split('/').filter(Boolean)) {
    if (node == null || typeof node !== 'object') return undefined;
    node = node[key];
  }
  return node;
}

/**
 * A trainer asking about the process itself ("how long does this take?", "what will you need
 * from me?"). The model answered with made-up workflows and timings, or not at all, so the answer
 * is code's: PROCESS_ANSWER.
 */
const PROCESS_QUESTION =
  /\bhow long\b|\bhow (?:does|do|will) (?:this|it|you) work\b|\bwhat (?:will|do|would) you need\b|\bhow many questions\b|\bwhat happens next\b|\bhow does this go\b/i;

export function asksAboutProcess(text: string | null | undefined): boolean {
  return PROCESS_QUESTION.test(String(text ?? ''));
}

export const PROCESS_ANSWER =
  'About ten short questions, a few minutes in all. Then I show you a plan to review, and ' +
  'nothing is built until you approve it.';

/** The reply (or its card) told the trainer how long it takes, in minutes and questions. */
export function answersProcess(text: string | null | undefined): boolean {
  const value = String(text ?? '');
  return /\bminutes?\b/i.test(value) && /\bquestions?\b/i.test(value);
}

/**
 * Bookkeeping a trainer should not read: "I recorded your question as a note", "I added an empty
 * notes field", "a note that intake started". Saving the trainer's own words to the notes ("I've
 * added that to the notes") is fine to say; recording the chat itself is not.
 */
const NOTES_NARRATION =
  /\b(?:your|the) (?:opening |original |first )?question\b[^.!?\n]{0,40}\bnotes?\b|\bnotes?\b[^.!?\n]{0,40}\byour (?:opening |original |first )?question\b|\bempty notes?\b|\bnotes? field\b|\bnote that (?:intake|we|you asked)\b|\b(?:recorded|saved|noted|logged) your (?:opening |original |first )?question\b/i;

export function narratesNotes(text: string | null | undefined): boolean {
  return NOTES_NARRATION.test(String(text ?? ''));
}

/** The reply without its notes bookkeeping sentences; '' when nothing else is left. */
export function withoutNotesNarration(text: string | null | undefined): string {
  return (String(text ?? '').match(/[^.!?\n]+[.!?]*\s*/g) ?? [])
    .filter((sentence) => !NOTES_NARRATION.test(sentence))
    .join('')
    .trim();
}
