/**
 * THE interview's shape (assistant book plan P5, stories B1–B8, A4, G5): the essentials, their
 * order, what answers each, and the "Going deeper" topics after them. Everything that decides
 * what the interview asks, in what order, when the form unlocks and what a skip does lives in
 * this one file, so the real-author design sessions (story G7) can change it in one place.
 *
 * PROVISIONAL. The plan says the essentials list and the question order hold only until real
 * authors have been through the moderated sessions (P0 design sprint, which a person runs). Until
 * those results are read, this is the plan's current design: what it is for, who it serves, its
 * name, its language, and a knowledge source or an explicit "add later" (B3). Tone and how it
 * answers start from sensible defaults and are asked in Going deeper.
 *
 * The web app reads all of this from `GET v1/chatbots/:id/copilot/interview` (labels, order,
 * done or not); it keeps no list of its own.
 *
 * Plain data and pure functions only: the stage machine (`util/interview-state.util.ts`) and the
 * copilot's prompt block both read it.
 */

export type InterviewStageId = 'essentials' | 'deeper';

/**
 * How the author answers (story C3): `typed` for an open fact (a name, what it is for), with
 * "Suggest a few" on request; `options` for a real choice, 2 to 4 options with one Recommended.
 */
export type InterviewAnswerStyle = 'typed' | 'options';

/**
 * What "I don't know yet" does on this topic:
 * - `later`: counts the topic as settled for now ("add later") and moves on. Only the knowledge
 *   essential does this (B3: "a knowledge source or an explicit add later").
 * - `suggest`: the copilot offers a few options to choose from, with one recommended. Used for
 *   essentials, which the form waits for.
 * - `todo`: moves on and puts it on the to-do list (B5). Every Going-deeper topic.
 */
export type InterviewDontKnow = 'later' | 'suggest' | 'todo';

export interface InterviewTopic {
  id: string;
  stage: InterviewStageId;
  /** As the author reads it in the "Filled so far" strip and the stage indicator. */
  label: string;
  /**
   * The config-registry fields an answer fills (`config/config-fields.ts`). For an essential, the
   * topic is done when any of them holds a real value: the stage comes from the SAVED
   * configuration (B3), so an edit in the form counts and changing an answer back to empty sends
   * the interview back to it. `sources` is the knowledge pseudo-field: done when the assistant
   * has a document, an address or a typed passage.
   */
  fields: string[];
  /** What to find out, for the copilot. It asks in its own words, never this sentence verbatim. */
  ask: string;
  // COPY: needs approval (build in minutes, 25 Dec): every `prompt`, `suggestions`, `why` and `hint`.
  /**
   * The question as the author reads it when code asks it (the build lane), with ready answers to
   * tap, one line on why it matters and a hint. The same four things a template's setup question
   * carries (`SetupQuestion`), so a blank start and a template start are asked the same way.
   */
  prompt: string;
  suggestions?: string[];
  why?: string;
  hint?: string;
  /** `false`: the form waits for it, so it is never offered "Skip for now". */
  skip?: boolean;
  answerStyle: InterviewAnswerStyle;
  dontKnow: InterviewDontKnow;
  /**
   * For a Going-deeper topic that already has a sensible default (tone, how it answers): the
   * copilot cites the current value and asks whether it is still right (B8) rather than asking
   * from nothing.
   */
  hasDefault?: boolean;
  /**
   * For an essential whose field starts with a default (every new draft answers in English): the
   * default alone does not count. It is done once the author changed it, or confirmed it when
   * asked (the copilot marks it answered).
   */
  confirmDefault?: boolean;
}

/** The knowledge pseudo-field: documents, addresses or typed passages, not a registry field. */
export const SOURCES_FIELD = 'sources';

/**
 * The interview, in order. Essentials first (the form and preview unlock when every one is done,
 * A4), then Going deeper.
 */
export const INTERVIEW_TOPICS: readonly InterviewTopic[] = [
  // ── Essentials (B3) ──
  {
    id: 'purpose',
    prompt: 'What should your good bot help people with?',
    why: 'Everything else follows from this.',
    suggestions: [
      'Answer questions about our services',
      'Help people find support near them',
      'Take callback requests',
      'Share our hours and how to reach us',
    ],
    skip: false,
    stage: 'essentials',
    label: 'What it is for',
    fields: ['purposeNote', 'purpose'],
    ask: 'what the good bot should help people with, in the author’s own words',
    answerStyle: 'typed',
    dontKnow: 'suggest',
  },
  {
    id: 'audience',
    prompt: 'Who will use it?',
    why: 'It sets how it speaks and what it assumes.',
    suggestions: [
      'People who contact our helpline',
      'Young people (16 to 25)',
      'Families and carers',
      'Our volunteers and staff',
    ],
    skip: false,
    stage: 'essentials',
    label: 'Who it serves',
    // D1: a new audience text field. `audienceAge` alone is a safety setting, not an answer.
    fields: ['audience'],
    ask: 'who will use the good bot (for example volunteers, young people, families of patients)',
    answerStyle: 'typed',
    dontKnow: 'suggest',
  },
  {
    id: 'name',
    prompt: 'What should we call it?',
    why: 'It’s the name people see when they chat.',
    // COPY: needs approval (build in minutes, 25 Dec)
    suggestions: ['Saathi', 'Umeed', 'Sahara', 'Mitra'],
    hint: 'Saathi means companion, Umeed hope, Sahara support, Mitra friend. Or type your own, like “Saathi Helpline”.',
    skip: false,
    stage: 'essentials',
    label: 'Name',
    fields: ['name'],
    ask: 'what to call the good bot',
    answerStyle: 'typed',
    dontKnow: 'suggest',
  },
  {
    id: 'language',
    prompt: 'Which languages should it answer in?',
    why: 'It answers in the language each person writes in.',
    suggestions: [
      'English',
      'Hindi',
      'Marathi',
      'Hinglish',
      'English and Hindi',
    ],
    skip: false,
    stage: 'essentials',
    label: 'Language',
    fields: ['languages'],
    ask: 'which language or languages it should answer in',
    answerStyle: 'options',
    dontKnow: 'suggest',
    confirmDefault: true,
  },
  {
    id: 'knowledge',
    prompt:
      'Now give it something to know: paste some text about your service here, add a document or a link, or add it later.',
    why: 'It answers from what you give it, not from guesses.',
    stage: 'essentials',
    label: 'Something it knows',
    fields: [SOURCES_FIELD],
    ask:
      'a document, a website or some pasted text it should answer from (the screen shows the ' +
      'ways to add one; the author may also choose to add it later)',
    answerStyle: 'typed',
    dontKnow: 'later',
  },

  // ── Going deeper ──
  {
    id: 'tone',
    prompt: 'How should it sound?',
    why: 'The same answer lands differently in a different voice.',
    suggestions: ['Warm', 'Friendly', 'Professional', 'Formal'],
    stage: 'deeper',
    label: 'Tone',
    fields: ['tone'],
    ask: 'how it should sound',
    answerStyle: 'options',
    dontKnow: 'todo',
    hasDefault: true,
  },
  {
    id: 'answerMode',
    prompt:
      'Should it answer only from what you give it, or also from general knowledge?',
    why: 'Only from what you give it is safer; general knowledge covers more.',
    suggestions: ['Only from what I give it', 'Also from general knowledge'],
    stage: 'deeper',
    label: 'How it answers',
    fields: ['answerMode'],
    ask: 'whether it answers only from the author’s documents or may also use general knowledge',
    answerStyle: 'options',
    dontKnow: 'todo',
    hasDefault: true,
  },
  {
    id: 'greeting',
    prompt: 'What should it say first, when someone starts a chat?',
    why: 'A clear first line tells people what they can ask.',
    hint: 'One or two lines, like “Hello, I can help you find free legal aid near you.”',
    stage: 'deeper',
    label: 'Greeting',
    fields: ['introduction'],
    ask: 'the first thing it says to someone',
    answerStyle: 'typed',
    dontKnow: 'todo',
  },
  {
    id: 'decline',
    prompt:
      'What should it say when it doesn’t know, and where should it point people?',
    why: 'A good “I don’t know” still gets the person to help.',
    suggestions: [
      'I’m not sure about that. Would you like someone from our team to call you back?',
      'I don’t know that one yet. Please call our helpline and we’ll help.',
      'I can’t answer that here. Please contact our team directly.',
    ],
    stage: 'deeper',
    label: 'When it cannot answer',
    // Good Bots phase 1: what it says is a part of "When it doesn't know".
    fields: ['noAnswerMode'],
    ask: 'what it says when it does not know, and where it points people',
    answerStyle: 'typed',
    dontKnow: 'todo',
  },
  {
    id: 'rules',
    prompt: 'Is there anything it must never do or say?',
    why: 'These are lines it won’t cross, whatever it is asked.',
    suggestions: [
      'Never give medical or legal advice',
      'Never ask for someone’s address or ID number',
      'Never promise an outcome or a time',
    ],
    stage: 'deeper',
    label: 'Your own rules',
    fields: ['extraNever'],
    ask: 'anything it must never do or say, beyond the safety setting',
    answerStyle: 'typed',
    dontKnow: 'todo',
  },
];

/**
 * The first question of a scratch interview, written by code, not the model, so it appears at once
 * (story A2: "within about two seconds") and costs nothing. Every question after it is the
 * copilot's, in its own words.
 */
export const INTERVIEW_OPENING = {
  topic: 'purpose',
  // COPY: needs approval (no source in the stories or the P0 state copy)
  prompt: 'What should your good bot help people with?',
} as const;

/** The stages as the author reads them (B3: "Essentials 3 of 5 · then: Going deeper"). */
export const INTERVIEW_STAGE_LABELS: Record<InterviewStageId, string> = {
  essentials: 'Essentials',
  deeper: 'Going deeper',
};

/**
 * Question limits per stage (B3: "Each stage has a question limit, so the interview stays short").
 * A clarifying follow-up counts. Past the limit the copilot may not ask in that stage again: in
 * essentials it offers the form's emergency route by saying what is missing, in Going deeper it
 * finishes. Provisional, like the list.
 */
export const INTERVIEW_LIMITS = {
  essentials: { maxQuestions: 12 },
  deeper: { maxQuestions: 8 },
  /** FX15 F8: a stage's limit is at least its topics plus this many follow-ups. */
  clarifications: 2,
} as const;

/** How an interview was started: from scratch, or "make it yours" after a template (A3, G5). */
export type InterviewMode = 'scratch' | 'template';

/**
 * Why the form opened (A4): every essential is in; a template start (already filled); or the
 * emergency exit, when the copilot could not answer after one retry or credits are at $0 (X3, X4).
 */
export type InterviewUnlockReason =
  | 'essentials'
  | 'template'
  | 'ai_unavailable'
  | 'credits';

export const EMERGENCY_UNLOCK_REASONS: readonly InterviewUnlockReason[] = [
  'ai_unavailable',
  'credits',
];

export const topicById = (id: string): InterviewTopic | undefined =>
  INTERVIEW_TOPICS.find((topic) => topic.id === id);

export const essentialTopics = (): InterviewTopic[] =>
  INTERVIEW_TOPICS.filter((topic) => topic.stage === 'essentials');
