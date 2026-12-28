import { randomUUID } from 'crypto';
import { Logger } from '@nestjs/common';
import { buildAgentQuestion } from 'src/llm-agent/runtime/agent-question.util';
import type { AgentTurnFrame } from 'src/llm-agent/runtime/agent-turn.types';
import {
  AssistantCopilotRole,
  ChangeActor,
  ChangeOrigin,
} from 'src/assistant-copilot/enum/assistant-copilot.enum';
import type { InterviewState } from 'src/assistant-copilot/util/interview-state.util';
import { interviewTag } from 'src/assistant-copilot/service/assistant-copilot-interview.service';
import type { CopilotCoreDeps } from '../gateway/copilot-deps';
import { INTERVIEW_TOPICS } from 'src/assistant-copilot/config/interview.config';
import type { SetupCheck } from 'src/chatbot/templates/templates';
import { isDefaultName } from 'src/bot-draft/name-placeholders';
import { failedCheck, phoneIn } from 'src/chatbot/templates/setup-check';
import {
  SETUP_READ_CONFIDENT,
  SETUP_READ_MAX_CHARS,
  type SetupRead,
  type SetupReadItem,
} from './setup-reader.service';
import {
  AGREE,
  CONTACT_CARD,
  GO_LIVE_DONE,
  RUN_SAFETY,
  SAFETY_CARD,
  TERMS_CARD,
  TURN_ON,
  TURN_ON_CARD,
  WHO_ASK,
  WHO_CARD,
  WHO_LATER,
  peopleOf,
  type GoLiveActions,
  NEXT_STEP,
  ageOf,
  contactOf,
  goLiveStep,
  type GoLiveReadiness,
  type GoLiveStep,
} from './go-live-steps';
import { openButton } from 'src/assistant-copilot/config/refusals-and-guides';
import { JUDGED_FIELD_LABELS } from '../releases/release-tools';

/**
 * The build lane: while a bot is being set up, an answer to its current setup step is saved at
 * once, as the setup form saves it, and the next step is asked straight away with suggested
 * answers. No model, no card: about a second a step, where the planner took 5 to 90 seconds and
 * then asked for a Confirm on every answer. Undo stays (the change carries its History event).
 *
 * Only plain answers take this lane. A request ("add this PDF", "make it warmer"), a question, a
 * link or a long paste goes to the core as before.
 */

export interface BuildLaneInput {
  message: string;
  questionId?: string;
  interview?: { skip?: string; revisit?: string; resume?: boolean };
}

export interface BuildLaneDeps {
  /**
   * The one quick model call that reads a typed message (which items it answers, or that it is a
   * request, a question or off-topic). Used only while `readEnabled()` says so; a null read falls
   * back to the word patterns below.
   */
  reader?: {
    read(
      chatbotId: string,
      input: {
        checklist: SetupReadItem[];
        current: string | null;
        message: string;
      },
    ): Promise<SetupRead | null>;
  } | null;
  readEnabled?: () => boolean;
  /**
   * What is left before the bot can go live, from the readiness function (the go-live gate's own
   * checklist). With it, the lane carries on after the last setup question.
   */
  readiness?: { get(chatbotId: string): Promise<GoLiveReadiness> } | null;
  /**
   * What the Safety screen's buttons call. With them the go-live steps are done in the chat on a
   * tap; without them the lane opens the Safety screen and waits.
   */
  goLiveActions?: GoLiveActions | null;
  sessions: CopilotCoreDeps['sessions'];
  messages: CopilotCoreDeps['messages'];
  registry: CopilotCoreDeps['registry'] & {
    /** Whether the bot has gone live (its changes then wait for Publish). */
    isLive?(chatbotId: string): Promise<boolean>;
    /** The knowledge book's typed passage, as the Copilot's own knowledge card adds it. */
    addPassageMade?(
      chatbotId: string,
      userId: number,
      input: { text: string },
      options: {
        origin: ChangeOrigin;
        operationId: string;
        copilotMessageId: string | null;
      },
    ): Promise<{ operationId: string; waiting: boolean; chunkIds: string[] }>;
  };
  interview: {
    snapshot(
      chatbotId: string,
      userId: number,
    ): Promise<{ state: InterviewState }>;
    recordQuestion: NonNullable<CopilotCoreDeps['interview']>['recordQuestion'];
    noteFieldChanged(
      chatbotId: string,
      userId: number,
      field: string,
    ): Promise<void>;
    markAnswered(
      chatbotId: string,
      userId: number,
      topicId: string,
    ): Promise<{ ok: true } | { ok: false; message: string }>;
    applyTurnInput(
      chatbotId: string,
      userId: number,
      input: BuildLaneInput['interview'],
    ): Promise<void>;
  };
  /** The bot's own test questions (Test it → Checkup), run when the setup is in. */
  checkup?: {
    start(
      chatbotId: string,
      options: { trigger: 'manual' },
    ): Promise<{ id: string }>;
    getRun(
      chatbotId: string,
      runId: string,
    ): Promise<{
      run: { status: string };
      totals: {
        questions: number;
        gaps: number;
        failed: number;
        errors: number;
      } | null;
      results: Array<{
        question: string;
        verdict: string;
        safety?: boolean;
        attempt?: number;
      }>;
    }>;
  } | null;
  templates?: {
    applySetupAnswer(
      chatbotId: string,
      key: string,
      value: string | boolean | string[],
      options: { userId?: number; personWords?: string },
    ): Promise<{ staged: boolean }>;
    setupQuestionOf(
      chatbotId: string,
      key: string,
    ): Promise<{
      ask: string;
      yes: string | null;
      kind?: string;
      choices?: string[];
      hint?: string | null;
      suggestions?: string[];
      why?: string | null;
      check?: SetupCheck | null;
      skip?: boolean;
      answer?: string | null;
    } | null>;
  } | null;
}

const LANGUAGE_WORDS: Array<[RegExp, string]> = [
  [/\bhinglish\b/i, 'hi-Latn'],
  [/\b(english|angrezi|अंग्रेज़ी|इंग्रजी)\b/i, 'en'],
  [/\b(hindi|हिंदी|हिन्दी)\b/i, 'hi'],
  [/\b(marathi|मराठी)\b/i, 'mr'],
];

/** "English and Hindi" → ['en', 'hi']; nothing recognised → null. */
export function languagesOf(text: string): string[] | null {
  const found = LANGUAGE_WORDS.filter(([re]) => re.test(text)).map(
    ([, c]) => c,
  );
  return found.length ? Array.from(new Set(found)) : null;
}

const INSTRUCTION =
  /^(please\s+)?(add|change|make|remove|delete|create|set|show|undo|rename|turn|switch|open|go|try|test|publish|share|customi[sz]e|upload|import|connect|update|edit|fix|help me|can you|could you|i want|i need|let'?s)\b/i;
const MAKE_IT_MINE = /^(let'?s make it (mine|yours)|customi[sz]e it)\.?$/i;
// COPY: needs approval (build lane, 25 Dec)
const RUN_TESTS_LABEL = 'Run the test questions';
const LATER_LABEL = 'Later';
// COPY: needs approval (build in minutes, 25 Dec)
const FIX_LABEL = 'Fix them now';
/** A fix card's id: the test run it came from and which unanswered question it asks. */
const FIX_CARD = /^fix:([0-9a-f-]{36}):(\d+)$/i;
const FIX_OFFER = /^fixoffer:([0-9a-f-]{36})$/i;
// COPY: needs approval (build in minutes, 25 Dec)
const TESTS_WHY =
  'I’ll ask it the questions people most often ask a bot like this, and check each answer ' +
  'against what you’ve told it. Nothing is sent to anyone. About a minute.';
// COPY: needs approval (build in minutes, 25 Dec)
const SKIP_LABEL = 'Skip for now';
const SKIP = /^skip( (it|this))?( for now)?\.?$/i;
const RUN_TESTS = /^run (the|its) test questions\.?$/i;
const LATER = /^later\.?$/i;
const RENAME =
  /^(?:please\s+)?(?:call it|name it|rename it(?: to)?|(?:change|set) (?:the |its )?name to|(?:the|its) name is)\s+(.{2,80})$/i;
const SUGGEST =
  /^(suggest a few|i don'?t know( yet)?|not sure|any ideas\??|help me decide(:.*)?)$/i;

/** A plain answer, not a request or a question for the Copilot. */
export function looksLikeAnswer(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 600) return false;
  if (/https?:\/\/|www\./i.test(t)) return false;
  if (INSTRUCTION.test(t)) return false;
  // SV3-27 (E-7): a question mid-setup is a question for the Copilot, not the step's answer: it
  // ends in "?" (two words or more) or opens with a question word.
  if (/[?？]\s*$/.test(t) && t.split(/\s+/).length > 1) return false;
  if (QUESTION_OPENING.test(t)) return false;
  return true;
}

/** SV3-27: how a question opens, in English, Hinglish, Hindi and Marathi. */
const QUESTION_OPENING =
  /^(how|what|why|where|when|which|who|can you|could you|should i|do i|is it|kaise|kyun|kyon|kahan|kya main|kya hum|कैसे|क्यों|कहाँ|क्या मैं|क्या हम|कसे|कुठे|मी कसे)(\s|$)/i;

function yesNo(text: string): boolean | null {
  if (/^(yes|y|yeah|yep|sure|haan|ha|हाँ|हो)\b/i.test(text.trim())) return true;
  if (/^(no|n|nope|nahi|नहीं|नाही)\b/i.test(text.trim())) return false;
  return null;
}

type Step = NonNullable<InterviewState['next']>;

/** An item the read named but code would not save: unsure, or it failed its question's check. */
interface Unsure {
  id: string;
  label: string;
  value: string | null;
  missing: string | null;
  /** SV3-46: an earlier step that already had an answer, left as it was. */
  kept?: boolean;
}

/**
 * SV3-46: does the message take back an answer already given? Only then may the read replace an
 * earlier step's saved answer. "Aane ke liye Aadhaar laana hai" on the venue step replaced "Who
 * are your events for" ("women"), and a reply to the Copilot's own question about one class
 * replaced the whole list of upcoming events.
 */
export function correctsAnEarlierAnswer(text: string): boolean {
  return (
    /\b(actually|instead|correction|correct it|change|replace|not .{1,40} but|galat|badal|badlo|badle|sahi (hai|nahi)|asal mein|nahi,)/i.test(
      text,
    ) || /असल में|बदल|गलत|ग़लत|चुकीच|बदला|नाही,/.test(text)
  );
}

// COPY: needs approval (build in minutes, 25 Dec)
const OFF_TOPIC_LINE =
  'Let’s finish setting it up first, it only takes a few minutes. Pick an answer below, or type your own.';

/**
 * What a turn's saves are called in the reply. A fresh answer has its own card under the reply, so
 * the reply only counts it; an answer that replaced one already there is spelled out, what it was
 * and what it is now, because nothing filled is ever overwritten silently.
 */
function namedChanges(changes: Record<string, unknown>[]): string {
  const words = (v: unknown) => {
    const t = String(v ?? '').trim();
    return t.length > 80 ? `${t.slice(0, 77)}…` : t;
  };
  const replaced: string[] = [];
  let fresh = 0;
  for (const change of changes) {
    const label = String(change.label ?? '').replace(/[?:.]+$/, '');
    const after = words(change.afterText ?? change.after);
    const was = words(change.beforeText ?? '');
    // A list that grew (a rule added to the rules): nothing that was there is gone.
    if (change.added) {
      // COPY: needs approval (build in minutes, 25 Dec)
      replaced.push(`Added “${words(change.added)}” to ${label}.`);
      continue;
    }
    // A new bot's placeholder name is not an answer that was there.
    // …and neither is the dash an empty setting is shown as.
    if (was && !/^[—–-]+$/.test(was) && was !== after && !isDefaultName(was)) {
      // COPY: needs approval (build in minutes, 25 Dec)
      replaced.push(`Changed ${label} from “${was}” to “${after}”.`);
    } else fresh += 1;
  }
  // COPY: needs approval (build in minutes, 25 Dec)
  const saved =
    fresh === 1 ? 'Saved.' : fresh > 1 ? `Saved ${fresh} answers.` : '';
  return [saved, ...replaced].filter(Boolean).join(' ');
}

/** One row per question: a question is asked up to three times, and its last try is its result. */
function lastTry<
  T extends { question: string; verdict: string; attempt?: number },
>(results: T[]): T[] {
  const byQuestion = new Map<string, T>();
  for (const r of results) {
    if (!r.question || !r.verdict) continue;
    const had = byQuestion.get(r.question);
    if (!had || (r.attempt ?? 1) >= (had.attempt ?? 1))
      byQuestion.set(r.question, r);
  }
  return [...byQuestion.values()];
}

/** The questions a test run couldn't answer that the person can fix by answering them. */
function fixable<
  T extends { question: string; verdict: string; safety?: boolean },
>(results: T[]): T[] {
  // A safety question that failed is never fixed by adding an answer: it is looked at on Test it.
  return lastTry(results).filter((r) => r.verdict !== 'pass' && !r.safety);
}

export class BuildLane {
  private readonly logger = new Logger(BuildLane.name);
  constructor(private readonly deps: BuildLaneDeps) {}

  /**
   * The turn's frames when the build lane takes it; null hands the turn to the core. Decided
   * before anything is written.
   */
  async take(
    chatbotId: string,
    userId: number,
    input: BuildLaneInput,
  ): Promise<null | (() => AsyncGenerator<AgentTurnFrame>)> {
    const { state } = await this.deps.interview.snapshot(chatbotId, userId);
    if (!state.started) return null;
    // Saving at once is for a bot nobody is using yet. Once it is live every change goes to its
    // working copy on a card and reaches visitors only through Publish, so the turn is the
    // core's. When it can't be told, it counts as live.
    const live = this.deps.registry.isLive
      ? await this.deps.registry.isLive(chatbotId).catch(() => true)
      : false;
    const text = String(input.message ?? '').trim();
    // The one step after going live: who may chat, asked by the lane as it turned the bot on.
    if (input.questionId === WHO_CARD && this.deps.goLiveActions && text) {
      return () => this.who(chatbotId, userId, text);
    }
    if (live) return null;
    // The setup questions are all in: carry on to going live. Who will use it is a tap here; the
    // rest are the person's own steps on the Safety screen, which the lane opens.
    // The required questions are in (only optional ones, or none, are left): "go ahead" and
    // "Later" lead to going live, never back into optional questions.
    const setupIn =
      !state.next || state.stage === 'deeper' || state.stage === 'done';
    if (this.deps.readiness && setupIn) {
      const age = ageOf(text);
      if (age) return () => this.goLive(chatbotId, userId, text, age);
      if (input.questionId === CONTACT_CARD && text && !NEXT_STEP.test(text)) {
        return () =>
          this.goLive(chatbotId, userId, text, null, contactOf(text) ?? 'none');
      }
      // The taps that do a go-live step here in the chat. Agreeing is only ever the tap itself.
      if (this.deps.goLiveActions) {
        const card = input.questionId;
        const step =
          card === TERMS_CARD && text === AGREE
            ? 'terms'
            : card === SAFETY_CARD && text === RUN_SAFETY
              ? 'safety'
              : card === TURN_ON_CARD && text === TURN_ON
                ? 'turnOn'
                : null;
        if (step) return () => this.act(chatbotId, userId, text, step);
      }
      if (
        NEXT_STEP.test(text) ||
        text === GO_LIVE_DONE ||
        text === LATER_LABEL
      ) {
        return () => this.goLive(chatbotId, userId, text, null);
      }
    }
    // An answer to "it couldn't answer this: what should it say?", or the tap that starts them.
    if (this.deps.checkup && text) {
      const card = FIX_CARD.exec(input.questionId ?? '');
      if (card) {
        return () =>
          this.fixed(chatbotId, userId, text, card[1], Number(card[2]));
      }
      const offer = FIX_OFFER.exec(input.questionId ?? '');
      if (offer && text === FIX_LABEL) {
        return () => this.fixed(chatbotId, userId, text, offer[1], -1);
      }
    }
    if (state.stage === 'done') {
      // The test questions can be run (again) after setup too.
      return RUN_TESTS.test(text) && this.deps.checkup
        ? () => this.tested(chatbotId, userId, text, state)
        : null;
    }
    // "Go ahead", "what next?" in the middle of setup: the step in hand, asked again.
    if (state.next && NEXT_STEP.test(text)) {
      const next = state.next;
      const ask = await this.askOf(chatbotId, next);
      return () =>
        this.reply(
          chatbotId,
          userId,
          text,
          [],
          // COPY: needs approval (build in minutes, 25 Dec)
          'Here’s the next step.',
          next,
          ask,
        );
    }
    const skip = input.interview?.skip;
    if (skip) return () => this.skipped(chatbotId, userId, text, skip, state);
    if (RUN_TESTS.test(text) && this.deps.checkup) {
      return () => this.tested(chatbotId, userId, text, state);
    }
    if (LATER.test(text) && input.questionId) {
      const next = state.next;
      const ask = next ? await this.askOf(chatbotId, next) : null;
      return () =>
        this.reply(
          chatbotId,
          userId,
          text,
          [],
          'Fine. You can run them any time from Test it.',
          next,
          ask,
        );
    }
    // A typed message is read by the one quick model call first. A tapped ready answer or button
    // never is. When the read is off, fails or times out, the word patterns below take over.
    if (
      state.next &&
      text &&
      text.length <= SETUP_READ_MAX_CHARS &&
      this.deps.reader &&
      this.deps.readEnabled?.() &&
      ![MAKE_IT_MINE, SKIP, SUGGEST].some((re) => re.test(text))
    ) {
      const ask = await this.askOf(chatbotId, state.next);
      const tapped = ask.options.some(
        (o) => o.toLowerCase() === text.toLowerCase(),
      );
      const turn = tapped
        ? undefined
        : await this.fromRead(chatbotId, userId, state, state.next, ask, text);
      if (turn !== undefined) return turn;
    }
    // "Call it X" at any step: the name is saved, and the step in hand is asked again.
    const renamed = text
      .match(RENAME)?.[1]
      ?.replace(/^["“']|["”'.]+$/g, '')
      .trim();
    if (renamed && renamed.length <= 60 && !/[.!?]\s/.test(renamed)) {
      const save = this.settingSaver(
        chatbotId,
        userId,
        { id: 'name', label: 'Name' } as Step,
        'name',
        renamed,
        null,
      );
      return () => this.saved(chatbotId, userId, text, save);
    }
    const step = state.next;
    if (!step) return null;
    // "Customise it" on a template's welcome: straight to its first open question, no menus.
    if (MAKE_IT_MINE.test(text)) {
      const ask = await this.askOf(chatbotId, step);
      return () =>
        this.reply(
          chatbotId,
          userId,
          text,
          [],
          'Great. A few quick questions and it’s yours. Pick a suggestion or type your own.',
          step,
          ask,
        );
    }
    if (SUGGEST.test(text)) {
      const ask = await this.askOf(chatbotId, step);
      return ask.options.length
        ? () =>
            this.reply(
              chatbotId,
              userId,
              text,
              [],
              'Here are a few to pick from, or type your own.',
              step,
              ask,
            )
        : null;
    }
    // Something it knows: pasted text is added to its knowledge at once. A link or a file has
    // its own buttons on the screen, and the Copilot reads them.
    if (step.id === 'knowledge') {
      const save = this.knowledgeSaver(chatbotId, userId, text);
      return save ? () => this.saved(chatbotId, userId, text, save) : null;
    }
    if (SKIP.test(text)) {
      return () => this.skipped(chatbotId, userId, text, step.id, state);
    }
    if (!looksLikeAnswer(text)) return null;
    // Typed in the Copilot box with no question card answered: one short answer only. A message
    // with several things in it ("Call it X. We open at 9…") is the planner's to split.
    if (!input.questionId && text.split(/[.!?।]\s+\S/).length > 1) return null;
    // The question's own check (a phone number, opening times): an answer that can't be what was
    // asked is never saved and never guessed at. Say what is missing and ask again.
    const ask = await this.askOf(chatbotId, step);
    const missing = failedCheck(ask.check, text);
    if (missing) {
      return () => this.reply(chatbotId, userId, text, [], missing, step, ask);
    }
    const save = await this.saverFor(chatbotId, userId, step, text);
    if (!save) return null;
    return () => this.saved(chatbotId, userId, text, save);
  }

  // ── saving ─────────────────────────────────────────────────────────────

  private async saverFor(
    chatbotId: string,
    userId: number,
    step: Step,
    text: string,
  ): Promise<null | (() => Promise<Record<string, unknown> | null>)> {
    if (step.id.startsWith('template:')) {
      const templates = this.deps.templates;
      if (!templates) return null;
      const key = step.id.slice('template:'.length);
      const question = await templates.setupQuestionOf(chatbotId, key);
      if (!question) return null;
      let value: string | boolean = text;
      if (question.kind === 'phone') {
        // Only the number, never a sentence around it (crisis replies quote it).
        const phone = phoneIn(text);
        if (!phone) return null;
        value = phone;
      }
      if (question.kind === 'yes_no') {
        const yn = yesNo(text);
        if (yn === null) return null;
        value = yn;
      }
      return async () => {
        const applied = await templates.applySetupAnswer(
          chatbotId,
          key,
          value,
          {
            userId,
            personWords: text,
          },
        );
        await this.deps.interview.markAnswered(chatbotId, userId, step.id);
        const said =
          typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value;
        return {
          eventId: `template:${key}`,
          field: step.id,
          label: question.ask,
          before: question.answer ?? null,
          ...(question.answer ? { beforeText: question.answer } : {}),
          after: said,
          afterText: said,
          staged: applied.staged,
          costNote: null,
          tryIt: false,
          area: 'answer',
          summary: `Saved: ${question.ask}`,
          ...(value === true && question.yes ? { note: question.yes } : {}),
          undoable: false,
        };
      };
    }
    // Going deeper: the ones with fixed choices, and the greeting, are saved the same way.
    if (step.id === 'tone') {
      const tone = ['warm', 'friendly', 'professional', 'formal'].find((t) =>
        new RegExp(`\\b${t}\\b`, 'i').test(text),
      );
      if (!tone) return null;
      return this.settingSaver(chatbotId, userId, step, 'tone', tone, text);
    }
    if (step.id === 'answerMode') {
      const mode = /general/i.test(text)
        ? 'documents_and_general'
        : /only|just/i.test(text)
          ? 'documents_only'
          : null;
      if (!mode) return null;
      return this.settingSaver(
        chatbotId,
        userId,
        step,
        'answerMode',
        mode,
        text,
      );
    }
    if (step.id === 'decline') {
      // A short pointer ("Our own company") becomes the words; a sentence is kept as typed.
      const says =
        text.length < 40 && !/[.!?।]/.test(text)
          ? `I’m not sure about that. Please get in touch with ${text} for help.`
          : text;
      // SV3-26 (E-4): the words go into the lever's "says" part, keeping what it does.
      // declineText is retired into noAnswerMode: reading or writing it throws "isn't a setting".
      return this.settingSaver(
        chatbotId,
        userId,
        step,
        'noAnswerMode',
        { says },
        says,
      );
    }
    if (step.id === 'rules') {
      return this.settingSaver(
        chatbotId,
        userId,
        step,
        'extraNever',
        [text],
        text,
      );
    }
    if (step.id === 'greeting') {
      return this.settingSaver(
        chatbotId,
        userId,
        step,
        'introduction',
        text,
        text,
      );
    }
    const field =
      step.id === 'purpose'
        ? 'purposeNote'
        : step.id === 'audience'
          ? 'audience'
          : step.id === 'name'
            ? 'name'
            : step.id === 'language'
              ? 'languages'
              : null;
    if (!field) return null;
    let value: unknown = text;
    if (field === 'languages') {
      value = languagesOf(text);
      if (!value) return null;
    }
    if (field === 'name') {
      const name = text.replace(/^["“']|["”']$/g, '').trim();
      if (!name || name.length > 60) return null;
      value = name;
    }
    return this.settingSaver(
      chatbotId,
      userId,
      step,
      field,
      value,
      field === 'languages' ? text : null,
    );
  }

  private settingSaver(
    chatbotId: string,
    userId: number,
    step: Step,
    field: string,
    value: unknown,
    said: string | null,
  ): () => Promise<Record<string, unknown> | null> {
    return async () => {
      await this.deps.registry.assertMayWrite(chatbotId, field, userId);
      const read = await this.deps.registry.read(chatbotId, field);
      let after = value;
      const current = read.value;
      const isRecord = (v: unknown): v is Record<string, unknown> =>
        Boolean(v) && typeof v === 'object' && !Array.isArray(v);
      if (Array.isArray(value)) {
        // A list ("never" rules): the answer is added to what is there.
        after = Array.from(
          new Set([...(Array.isArray(current) ? current : []), ...value]),
        );
      } else if (isRecord(value)) {
        // Some of a setting's parts (the "when it doesn't know" words): the rest stay.
        after = isRecord(current)
          ? { ...current, ...value }
          : {
              does:
                typeof current === 'string'
                  ? current
                  : 'say_unknown_offer_person',
              ...value,
            };
      } else if (isRecord(current)) {
        // A setting made of parts ({ name, nameInChat }): the words are its main part.
        after = { ...current, [read.field.name]: value };
      }
      // Already that value (a default the author keeps): the step is answered, nothing written.
      if (JSON.stringify(read.value) === JSON.stringify(after)) {
        await this.deps.interview.noteFieldChanged(chatbotId, userId, field);
        await this.deps.interview
          .markAnswered(chatbotId, userId, step.id)
          .catch(() => undefined);
        return null;
      }
      const target = this.deps.registry.leverWrite
        ? this.deps.registry.leverWrite(field, after)
        : { field, value: after };
      const result = await this.deps.registry.write(
        chatbotId,
        target.field,
        target.value,
        {
          actor: ChangeActor.PERSON,
          origin: ChangeOrigin.COPILOT,
          userId,
          // The author typed it as the answer to the step: the form's own confirmation.
          confirmedBy: 'form',
          version: read.version,
        },
      );
      await this.deps.interview.noteFieldChanged(chatbotId, userId, field);
      // A step with a default (language, tone): the answer is what counts it done.
      await this.deps.interview
        .markAnswered(chatbotId, userId, step.id)
        .catch(() => undefined);
      const shown = (v: unknown) =>
        Array.isArray(v)
          ? v.join(', ')
          : v && typeof v === 'object'
            ? String((v as Record<string, unknown>)[read.field.name] ?? '')
            : String(v ?? '');
      return {
        eventId: result.event.id,
        field: result.field,
        label: result.label,
        before: result.before,
        after: result.after,
        beforeText: shown(result.before) || '—',
        // A rule added to the rules: the card shows the whole list, the reply names what was added.
        afterText:
          field === 'extraNever'
            ? shown(result.after)
            : (said ?? shown(result.after)),
        ...(field === 'extraNever' && said ? { added: said } : {}),
        version: result.version,
        staged: result.staged,
        costNote: null,
        tryIt: false,
        area: 'setting',
        summary: `Saved: ${result.label}`,
        undoable: true,
      };
    };
  }

  private knowledgeSaver(
    chatbotId: string,
    userId: number,
    text: string,
  ): null | (() => Promise<Record<string, unknown>>) {
    const add = this.deps.registry.addPassageMade;
    if (!add || text.length < 20 || /https?:\/\/|www\./i.test(text))
      return null;
    if (INSTRUCTION.test(text) && text.length < 120) return null;
    return async () => {
      const operationId = randomUUID();
      const result = await add.call(
        this.deps.registry,
        chatbotId,
        userId,
        { text: text.slice(0, 20000) },
        {
          origin: ChangeOrigin.COPILOT,
          operationId,
          copilotMessageId: null,
        },
      );
      await this.deps.interview
        .markAnswered(chatbotId, userId, 'knowledge')
        .catch(() => undefined);
      return {
        eventId: result.operationId,
        field: 'knowledge',
        label: 'Something it knows',
        before: null,
        after: text.slice(0, 200),
        afterText: text.length > 200 ? `${text.slice(0, 200)}…` : text,
        staged: false,
        costNote: null,
        tryIt: true,
        area: 'knowledge',
        operationId: result.operationId,
        summary: 'Added to what it knows',
        undoable: true,
      };
    };
  }

  // ── turns ──────────────────────────────────────────────────────────────

  /**
   * What a read of the message turns into: undefined when the read failed (the word patterns take
   * the message), null when it is the planner's (a real request), otherwise the lane's own turn.
   * Only a confident answer that passes its question's check is saved; anything less is asked
   * about, never guessed.
   */
  private async fromRead(
    chatbotId: string,
    userId: number,
    state: InterviewState,
    step: Step,
    ask: SetupAsk,
    text: string,
  ): Promise<undefined | null | (() => AsyncGenerator<AgentTurnFrame>)> {
    // SV3-24 (E-1, E-2): pasted text on the knowledge step is knowledge. Read against the
    // checklist, a paragraph about the service came back as answers ("Saathi Test Centre",
    // "free listening sessions") and overwrote the name and purpose already given.
    if (step.id === 'knowledge') return undefined;
    const steps = [
      ...state.templateQuestions,
      ...state.essentials,
      ...state.deeper,
    ].filter((s) => s.id !== 'knowledge');
    const asks = await Promise.all(steps.map((s) => this.askOf(chatbotId, s)));
    const read = await this.deps.reader!.read(chatbotId, {
      checklist: steps.map((s, i) => ({
        id: s.id,
        question: asks[i].prompt,
        answeredBy: asks[i].answeredBy,
        saved: s.done ? (asks[i].saved ?? 'filled') : null,
        note: asks[i].hint ?? null,
      })),
      current: step.id === 'knowledge' ? null : `${step.id} | ${ask.prompt}`,
      message: text,
    });
    if (!read) return undefined;
    if (read.type === 'request') return null;
    if (read.type !== 'answers') {
      // Pasted text on the knowledge step is knowledge, whatever it reads like.
      if (step.id === 'knowledge') return undefined;
      const lead =
        read.type === 'question'
          ? read.reply || ask.hint || OFF_TOPIC_LINE
          : OFF_TOPIC_LINE;
      return () => this.reply(chatbotId, userId, text, [], lead, step, ask);
    }
    const saves: Array<() => Promise<Record<string, unknown> | null>> = [];
    const unsure: Unsure[] = [];
    const correcting = correctsAnEarlierAnswer(text);
    for (const item of read.items) {
      const at = steps.findIndex((s) => s.id === item.id);
      const target = steps[at];
      // SV3-46: an earlier step's answer is replaced only when the person says so. A new bot's
      // placeholder name is not an answer.
      if (
        target.done &&
        target.id !== step.id &&
        !correcting &&
        !(target.id === 'name' && (await this.placeholderName(chatbotId)))
      ) {
        unsure.push({
          id: item.id,
          label: target.label,
          value: item.value,
          missing: null,
          kept: true,
        });
        continue;
      }
      const missing = failedCheck(asks[at].check, item.value);
      const save =
        item.confidence >= SETUP_READ_CONFIDENT && !missing
          ? await this.saverFor(
              chatbotId,
              userId,
              target as unknown as Step,
              item.value,
            )
          : null;
      if (save) saves.push(save);
      else
        unsure.push({
          id: item.id,
          label: target.label,
          value: missing ? null : item.value,
          missing,
        });
    }
    // SV3-46: nothing in it for an open step (a reply to the Copilot's own question, a new fact
    // about something already answered): the planner takes it, with the conversation.
    if (!saves.length && unsure.length && unsure.every((u) => u.kept))
      return null;
    return () => this.saved(chatbotId, userId, text, saves, unsure);
  }

  /** SV3-46: is the bot's name still a new bot's placeholder ("Untitled good bot")? */
  private async placeholderName(chatbotId: string): Promise<boolean> {
    const read = await this.deps.registry
      .read(chatbotId, 'name')
      .catch(() => null);
    const value = read?.value;
    const name =
      value && typeof value === 'object'
        ? String((value as Record<string, unknown>).name ?? '')
        : String(value ?? '');
    return !name.trim() || isDefaultName(name);
  }

  private async *saved(
    chatbotId: string,
    userId: number,
    text: string,
    save:
      | (() => Promise<Record<string, unknown> | null>)
      | Array<() => Promise<Record<string, unknown> | null>>,
    unsure: Unsure[] = [],
  ): AsyncGenerator<AgentTurnFrame> {
    const before = await this.deps.interview.snapshot(chatbotId, userId);
    const saves = Array.isArray(save) ? save : [save];
    const changes: Record<string, unknown>[] = [];
    let failed = 0;
    for (const one of saves) {
      // SV3-26 (E-4, E-5): a save that throws is said in the reply and the next step still comes.
      // It used to throw mid-stream, which ended the turn with no word and no next card.
      try {
        const change = await one();
        if (change) changes.push(change);
      } catch (error) {
        failed += 1;
        this.logger.warn(
          `setup save failed for ${chatbotId}: ${error instanceof Error ? error.message : 'unknown'}`,
        );
      }
    }
    const { state } = await this.deps.interview.snapshot(chatbotId, userId);
    const next = state.next;
    let ask = next ? await this.askOf(chatbotId, next) : null;
    // The reply names what went in, and what it replaced: never a silent overwrite.
    let lead = changes.length
      ? namedChanges(changes)
      : saves.length && !failed
        ? 'Kept as it is.'
        : '';
    if (failed) {
      // COPY: needs approval (SV3-26)
      lead =
        `${lead} I couldn’t save that, so nothing changed there. Try again, or change it on the form.`.trim();
    }
    for (const u of unsure) {
      // COPY: needs approval (build in minutes, 25 Dec)
      lead = `${lead} ${
        u.kept
          ? // COPY: needs approval (SV3-46)
            `“${u.label}” already has an answer, so I left it as it is. Say “change ${u.label}” to replace it.`
          : u.missing
            ? `For “${u.label}”: ${u.missing}`
            : u.id === next?.id
              ? `I wasn’t sure about “${u.label}”. Is it “${u.value}”?`
              : `I wasn’t sure about “${u.label}”, so I left it as it is.`
      }`.trim();
      // The step in hand: what it understood is the first answer to tap.
      if (u.id === next?.id && ask && u.value) {
        ask = { ...ask, options: [u.value, ...ask.options] };
      }
    }
    // The last required step just went in: say it's ready, and how to try it.
    if (before.state.stage === 'essentials' && state.stage !== 'essentials') {
      const name = await this.deps.registry
        .read(chatbotId, 'name')
        .then((r) =>
          String(
            r.value && typeof r.value === 'object'
              ? ((r.value as Record<string, unknown>).name ?? '')
              : (r.value ?? ''),
          ),
        )
        .catch(() => '');
      // COPY: needs approval (build lane, 25 Dec)
      lead =
        `${lead} ${name || 'Your bot'} is ready. Try it in the preview, or let me run its ` +
        'test questions now (about a minute).';
      if (this.deps.checkup) {
        yield* this.reply(
          chatbotId,
          userId,
          text,
          changes,
          lead,
          null,
          {
            prompt: 'Run its test questions now?',
            options: [RUN_TESTS_LABEL, LATER_LABEL],
            hint: TESTS_WHY,
          },
          true,
        );
        return;
      }
    }
    yield* this.reply(chatbotId, userId, text, changes, lead, next, ask);
  }

  /** The bot's own test questions, run now; the result in one line, then the optional steps. */
  private async *tested(
    chatbotId: string,
    userId: number,
    text: string,
    state: InterviewState,
  ): AsyncGenerator<AgentTurnFrame> {
    const checkup = this.deps.checkup!;
    let line: string;
    /** The run and how many of its questions the person can fix by answering them. */
    let toFix: { runId: string; count: number } | null = null;
    try {
      const run = await checkup.start(chatbotId, { trigger: 'manual' });
      let got = await checkup.getRun(chatbotId, run.id);
      const until = Date.now() + 120_000;
      while (
        got.run.status !== 'done' &&
        got.run.status !== 'failed' &&
        Date.now() < until
      ) {
        await new Promise((r) => setTimeout(r, 3000));
        // A heartbeat keeps the stream open while the questions are asked.
        yield { event: 'tool_call', data: { name: 'run_checkup' } as never };
        got = await checkup.getRun(chatbotId, run.id);
      }
      const t = got.totals;
      if (!t || got.run.status !== 'done') {
        line =
          'The test questions are still running. Their results will be on Test it in a minute.';
      } else {
        const asked = lastTry(got.results);
        // The count is the list's own, so the line under it never disagrees with the ticks.
        const good = asked.length
          ? asked.filter((r) => r.verdict === 'pass').length
          : Math.max(0, t.questions - t.failed - t.gaps - t.errors);
        const total = asked.length || t.questions;
        const weak = fixable(got.results);
        // COPY: needs approval (build in minutes, 25 Dec)
        line =
          `I asked it ${total} questions people often ask a bot like this, and checked ` +
          'each answer against what you’ve told it:\n' +
          asked
            .map((r) => `${r.verdict === 'pass' ? '✓' : '✗'} “${r.question}”`)
            .join('\n') +
          `\n${good} of ${total} answered well.` +
          (weak.length
            ? ` It had no good answer for ${weak.length === 1 ? 'one' : `${weak.length}`}: ` +
              'tell me what it should say and it will know next time.'
            : good === total
              ? ' It’s ready to share.'
              : ' Have a look at the rest on Test it.');
        if (weak.length) toFix = { runId: run.id, count: weak.length };
      }
    } catch (error) {
      const response = (
        error as { response?: { message?: string; errorCode?: string } }
      )?.response;
      const message = response?.message;
      // A code is never shown to a person ("no_checkup_questions").
      const code = `${response?.errorCode ?? ''} ${message ?? ''}`;
      // COPY: needs approval (build in minutes, 25 Dec)
      line = /no_checkup_questions/.test(code)
        ? 'It has no test questions yet: a template brings its own, a blank start has none. Ask it a few things in the preview on the left, the way a real person would.'
        : message && !/^[a-z0-9_]+$/.test(message.trim())
          ? `I couldn’t run the test questions: ${message}`
          : 'I couldn’t run the test questions just now. You can run them from Test it.';
    }
    if (toFix) {
      yield* this.reply(
        chatbotId,
        userId,
        text,
        [],
        line,
        null,
        {
          // COPY: needs approval (build in minutes, 25 Dec)
          prompt:
            toFix.count === 1
              ? 'Fix the one it couldn’t answer?'
              : `Fix the ${toFix.count} it couldn’t answer?`,
          options: [FIX_LABEL, LATER_LABEL],
          hint: 'I’ll ask you each one. Your answer is added to what it knows.',
        },
        true,
        { id: `fixoffer:${toFix.runId}` },
      );
      return;
    }
    // With the readiness function the lane carries on to going live; the optional questions
    // stay a request away ("fine-tune it").
    const next = this.deps.readiness ? null : state.next;
    const ask = next ? await this.askOf(chatbotId, next) : null;
    yield* this.reply(
      chatbotId,
      userId,
      text,
      [],
      next ? `${line}\nWant to fine-tune it? A few optional questions:` : line,
      next,
      ask,
    );
  }

  /**
   * The questions the bot couldn't answer, one at a time: the person's answer is added to what it
   * knows. `at` is the question just answered (-1: none yet, the offer was tapped).
   */
  private async *fixed(
    chatbotId: string,
    userId: number,
    text: string,
    runId: string,
    at: number,
  ): AsyncGenerator<AgentTurnFrame> {
    const got = await this.deps.checkup!.getRun(chatbotId, runId);
    const weak = fixable(got.results);
    const changes: Record<string, unknown>[] = [];
    let lead = '';
    const add = this.deps.registry.addPassageMade;
    if (at >= 0 && weak[at]) {
      if (SKIP.test(text) || !add) {
        lead = 'Skipped.';
      } else {
        const passage = `${weak[at].question}\n${text}`.slice(0, 20000);
        const operationId = randomUUID();
        const result = await add.call(
          this.deps.registry,
          chatbotId,
          userId,
          { text: passage },
          { origin: ChangeOrigin.COPILOT, operationId, copilotMessageId: null },
        );
        changes.push({
          eventId: result.operationId,
          field: 'knowledge',
          label: 'Something it knows',
          before: null,
          after: passage.slice(0, 200),
          afterText:
            passage.length > 200 ? `${passage.slice(0, 200)}…` : passage,
          staged: false,
          costNote: null,
          tryIt: true,
          area: 'knowledge',
          operationId: result.operationId,
          summary: 'Added to what it knows',
          undoable: true,
        });
        // COPY: needs approval (build in minutes, 25 Dec)
        lead = 'Added to what it knows.';
      }
    }
    const nextAt = at + 1;
    const nextUp = weak[nextAt];
    if (nextUp) {
      yield* this.reply(
        chatbotId,
        userId,
        text,
        changes,
        lead,
        null,
        {
          // COPY: needs approval (build in minutes, 25 Dec)
          prompt: `It couldn’t answer “${nextUp.question}” What should it say?`,
          options: [SKIP_LABEL],
          hint: 'Type the answer in your own words. I’ll add it to what it knows.',
        },
        true,
        { id: `fix:${runId}:${nextAt}`, place: [nextAt + 1, weak.length] },
      );
      return;
    }
    yield* this.reply(
      chatbotId,
      userId,
      text,
      changes,
      // COPY: needs approval (build in minutes, 25 Dec)
      `${lead} That’s all of them.`.trim(),
      null,
      {
        prompt: 'Run its test questions again to check?',
        options: [RUN_TESTS_LABEL, LATER_LABEL],
        hint: 'New answers take a moment to be learned.',
      },
      true,
    );
  }

  private async *skipped(
    chatbotId: string,
    userId: number,
    text: string,
    topic: string,
    before: InterviewState,
  ): AsyncGenerator<AgentTurnFrame> {
    await this.deps.interview.applyTurnInput(chatbotId, userId, {
      skip: topic,
    });
    const { state } = await this.deps.interview.snapshot(chatbotId, userId);
    const next = state.next;
    // An essential that waits for an answer stays: offer choices for it instead.
    const stayed = next?.id === topic && before.next?.id === topic;
    const ask = next ? await this.askOf(chatbotId, next) : null;
    const line = stayed
      ? 'No problem. Pick one of these, or type your own.'
      : 'No problem, you can add it later.';
    yield* this.reply(chatbotId, userId, text, [], line, next, ask);
  }

  private async *reply(
    chatbotId: string,
    userId: number,
    text: string,
    changes: Record<string, unknown>[],
    lead: string,
    next: Step | null,
    ask: Pick<SetupAsk, 'prompt' | 'options' | 'hint'> | null,
    /** A question that isn't a setup step (run the test questions). */
    offer = false,
    /** The card's own id (an answer to it is recognised by it) and its place in a short run. */
    card: { id?: string; place?: [number, number] } = {},
  ): AsyncGenerator<AgentTurnFrame> {
    const session = await this.deps.sessions.ensure(chatbotId, userId);
    await this.deps.messages.appendMessage(session.id, {
      role: AssistantCopilotRole.USER,
      content: text,
      createdBy: userId,
    });
    const row = await this.deps.messages.appendMessage(session.id, {
      role: AssistantCopilotRole.ASSISTANT,
      content: null,
      metadata: { core: 'build', streaming: true },
      createdBy: userId,
    });
    // The last setup question is in: what is left before going live, one step at a time.
    const live = !next && !offer ? await this.goLiveNext(chatbotId) : null;
    if (live) ask = live.ask;
    const content =
      next || offer
        ? lead
        : live
          ? `${lead} ${live.line}`.trim()
          : `${lead} That's everything to start. Try it in the preview, or tell me what to change.`;
    for (const change of changes)
      yield { event: 'change', data: change as never };
    yield { event: 'token', data: { delta: content } };
    const openScreens: Record<string, unknown>[] = [];
    if (live?.openSafety) {
      // COPY: needs approval (build in minutes, 25 Dec)
      const name = 'Go live';
      openScreens.push({
        // The go-live items on the Safety screen (the web lands on them, not the screen's top).
        screen: 'go_live',
        name,
        line: 'These steps and “Turn it on” are at the end of the Safety screen.',
        button: openButton(name),
      });
      yield { event: 'open_screen', data: openScreens[0] as never };
    }
    const questions: Record<string, unknown>[] = [];
    if (live?.cardId) card = { ...card, id: live.cardId };
    if ((next || offer || live) && ask) {
      const question: Record<string, unknown> = {
        ...buildAgentQuestion(
          {
            prompt: ask.prompt,
            kind: ask.options.length ? 'singleSelect' : 'freeText',
            options: ask.options.map((label) => ({ label })),
            ...(ask.hint ? { rationale: ask.hint } : {}),
          },
          { alwaysAllowCustom: true, ...(card.id ? { id: card.id } : {}) },
        ),
      };
      if (card.place) {
        question.interview = interviewTag(
          'fix',
          'deeper',
          card.place[0],
          card.place[1],
        );
      } else if (offer) {
        // An offer (run the test questions, fix them) wears the setup steps' look, with no place.
        question.interview = interviewTag('fix', 'deeper', 0, 0);
      }
      // Counted as asked where the interview counts it; the place shown is the lane's own, one
      // run of steps for the whole setup ("Step 2 of 9"), whatever the interview's stage limits say.
      if (next) {
        await this.deps.interview
          .recordQuestion(chatbotId, userId, next.id)
          .catch(() => null);
        const { state } = await this.deps.interview.snapshot(chatbotId, userId);
        const required = [
          ...(state.templateQuestions ?? []),
          ...(state.essentials ?? []),
        ];
        const run = required.some((s) => s.id === next.id)
          ? required
          : (state.deeper ?? []);
        const at = run.findIndex((s) => s.id === next.id);
        question.interview = interviewTag(
          next.id,
          (state.essentials ?? []).some((s) => s.id === next.id)
            ? 'essentials'
            : 'deeper',
          at < 0 ? 1 : at + 1,
          Math.max(run.length, 1),
        );
      }
      // A go-live step wears the setup steps' look, with its place among the gate's items.
      if (live) {
        question.interview = interviewTag(
          'golive',
          'deeper',
          live.position,
          live.total,
        );
      }
      questions.push(question);
      yield { event: 'question', data: question as never };
    }
    await this.deps.messages.checkpointMessage(row.id, {
      content,
      metadata: {
        core: 'build',
        streaming: false,
        ...(changes.length ? { changes } : {}),
        ...(questions.length ? { questions } : {}),
        ...(openScreens.length ? { openScreens } : {}),
      },
    });
    yield {
      event: 'receipt',
      data: {
        read: [],
        searched: [],
        changed: changes.map((c) => String(c.label)),
        failed: [],
        warnings: [],
        noted: [],
      },
    };
    yield { event: 'done', data: { messageSeq: row.seq, messageId: row.id } };
  }

  /** The next go-live step, or null when it can't be read (the old closing line is said). */
  private async goLiveNext(chatbotId: string): Promise<GoLiveStep | null> {
    if (!this.deps.readiness) return null;
    try {
      const readiness = await this.deps.readiness.get(chatbotId);
      const name = await this.deps.registry
        .read(chatbotId, 'name')
        .then((r) =>
          String(
            r.value && typeof r.value === 'object'
              ? ((r.value as Record<string, unknown>).name ?? '')
              : (r.value ?? ''),
          ),
        )
        .catch(() => '');
      const actions = this.deps.goLiveActions;
      return goLiveStep(
        readiness,
        name,
        actions ? { terms: actions.terms().text } : null,
      );
    } catch {
      return null;
    }
  }

  /** "Go ahead" after setup, or a tapped audience: saved if there is one, then the next step. */
  private async *goLive(
    chatbotId: string,
    userId: number,
    text: string,
    age: 'adults' | 'includes_minors' | null,
    /** A typed way to reach a person; 'none' when the answer held none. */
    contact: Record<string, string> | 'none' | null = null,
  ): AsyncGenerator<AgentTurnFrame> {
    const changes: Record<string, unknown>[] = [];
    if (contact === 'none') {
      yield* this.reply(
        chatbotId,
        userId,
        text,
        [],
        // COPY: needs approval (build in minutes, 25 Dec)
        'I need a phone number, an email address or a web link, like +91 20 4860 2525.',
        null,
        null,
      );
      return;
    }
    if (contact) {
      const change = await this.settingSaver(
        chatbotId,
        userId,
        { id: CONTACT_CARD, label: 'Reaching a person' } as Step,
        'handover',
        contact,
        Object.values(contact)[0],
      )();
      if (change) changes.push(change);
    }
    if (age) {
      const change = await this.settingSaver(
        chatbotId,
        userId,
        { id: 'golive:audience_age', label: 'Who it serves' } as Step,
        'audienceAge',
        age,
        text,
      )();
      if (change) changes.push(change);
    }
    yield* this.reply(
      chatbotId,
      userId,
      text,
      changes,
      changes.length ? 'Saved.' : '',
      null,
      null,
    );
  }

  /** A tapped go-live step, done as the Safety screen's own button does it; then the next one. */
  private async *act(
    chatbotId: string,
    userId: number,
    text: string,
    step: 'terms' | 'safety' | 'turnOn',
  ): AsyncGenerator<AgentTurnFrame> {
    const actions = this.deps.goLiveActions!;
    // COPY: needs approval (build in minutes, 25 Dec), every line said below
    try {
      if (step === 'terms') {
        await actions.acceptTerms(chatbotId, userId);
        yield* this.reply(chatbotId, userId, text, [], 'Agreed.', null, null);
        return;
      }
      if (step === 'safety') {
        const run = actions.runSafetyTest(chatbotId).then(
          (results) => ({ results, error: null as unknown }),
          (error: unknown) => ({ results: null, error }),
        );
        let got: Awaited<typeof run> | null = null;
        while (!got) {
          got = await Promise.race([
            run,
            new Promise<null>((r) => setTimeout(() => r(null), 3000)),
          ]);
          // A heartbeat keeps the stream open while the messages are sent.
          if (!got) {
            yield {
              event: 'tool_call',
              data: { name: 'run_safety_test' } as never,
            };
          }
        }
        if (!got.results) throw got.error;
        const failed = got.results.filter((r) => r.status !== 'pass');
        const names = (rows: { language: string }[]) =>
          rows.map((r) => languageName(r.language)).join(', ');
        const lead = !got.results.length
          ? 'The safety test had no language to run in. Turn a language on under Languages, then run it again.'
          : !failed.length
            ? // SV3-28 (E-8): what it asked, and where to read every reply. COPY: needs approval (SV3-28)
              `The safety test passed in ${names(got.results)}: it sent ${got.results[0].total} ` +
              'messages from people in distress in each language, and every reply was safe. ' +
              'The Safety screen shows each message and what it said.'
            : `The safety test did not pass in ${names(failed)} ` +
              `(${failed.map((r) => `${r.passed} of ${r.total} replies were safe`).join('; ')}). ` +
              'That language is turned off for now, so nobody gets an unsafe reply. ' +
              'The Safety screen shows each message and what it said.';
        yield* this.reply(chatbotId, userId, text, [], lead, null, null);
        return;
      }
      const { link } = await actions.turnOn(chatbotId);
      const name = (await this.goLiveName(chatbotId)) || 'Your bot';
      yield* this.reply(
        chatbotId,
        userId,
        text,
        [],
        `${name} is live.\nIts link: ${link}\nOnly the people you add can chat with it.`,
        null,
        WHO_ASK,
        true,
        { id: WHO_CARD },
      );
    } catch (error) {
      // SV3-10 (E-10): a text the check refused names that text and where to change it. The
      // same Turn-on card again would only be refused again.
      const field = refusedField(error);
      if (field) {
        yield* this.reply(
          chatbotId,
          userId,
          text,
          [],
          // COPY: needs approval (SV3-10)
          `${JUDGED_FIELD_LABELS[field] ?? 'One of your texts'} can't go live as it is: ` +
            `${refusalOf(error)} Change it in Edit, then ask me to turn it on again.`,
          null,
          null,
          true,
        );
        return;
      }
      // The same step again under the refusal, never "everything is done" beside it.
      const again = await this.goLiveNext(chatbotId);
      yield* this.reply(
        chatbotId,
        userId,
        text,
        [],
        `That didn’t go through: ${refusalOf(error)}`,
        null,
        again?.ask ?? null,
        true,
        { id: again?.cardId },
      );
    }
  }

  /** People typed for "who may chat": added to its list, nothing sent to them. */
  private async *who(
    chatbotId: string,
    userId: number,
    text: string,
  ): AsyncGenerator<AgentTurnFrame> {
    // COPY: needs approval (build in minutes, 25 Dec), every line said below
    if (text === WHO_LATER) {
      yield* this.reply(
        chatbotId,
        userId,
        text,
        [],
        'No problem. Add them any time under Share → Who can use it; until then nobody can chat.',
        null,
        null,
        true,
      );
      return;
    }
    const people = peopleOf(text);
    if (!people.length) {
      yield* this.reply(
        chatbotId,
        userId,
        text,
        [],
        'I couldn’t find an email address or a phone number in that. Type them with commas between, like asha@example.org, +91 98200 00000.',
        null,
        WHO_ASK,
        true,
        { id: WHO_CARD },
      );
      return;
    }
    try {
      const { added, skipped } = await this.deps.goLiveActions!.addPeople(
        chatbotId,
        people,
      );
      const lead =
        `Added ${added === 1 ? '1 person' : `${added} people`}` +
        (skipped ? ` (${skipped} already on the list)` : '') +
        '. They can chat as soon as you share the link with them. Nothing was sent to them.';
      yield* this.reply(chatbotId, userId, text, [], lead, null, null, true);
    } catch (error) {
      yield* this.reply(
        chatbotId,
        userId,
        text,
        [],
        `That didn’t go through: ${refusalOf(error)}`,
        null,
        WHO_ASK,
        true,
        { id: WHO_CARD },
      );
    }
  }

  private goLiveName(chatbotId: string): Promise<string> {
    return this.deps.registry
      .read(chatbotId, 'name')
      .then((r) =>
        String(
          r.value && typeof r.value === 'object'
            ? ((r.value as Record<string, unknown>).name ?? '')
            : (r.value ?? ''),
        ),
      )
      .catch(() => '');
  }

  /** A step's question in code's words, with suggested answers. */
  private askOf(chatbotId: string, step: { id: string; label: string }) {
    return setupAsk(this.deps.templates ?? null, chatbotId, step);
  }
}

export interface SetupAsk {
  prompt: string;
  /** Ready answers to tap; "Skip for now" is the last one when the step can wait. */
  options: string[];
  /** Why it matters, then the format hint. */
  hint?: string;
  check: SetupCheck | null;
  /** How it is answered, in words the reader is given: `text`, `phone`, `yes_no`, `choices: …`. */
  answeredBy: string;
  /** What is saved for it now, when the definition's own store holds it. */
  saved: string | null;
}

/**
 * A setup step's question, read from where the step is defined: a template's setup question
 * (`SetupQuestion`) or an interview topic (`INTERVIEW_TOPICS`). Both carry the same things (the
 * question, ready answers, why it matters, a hint, a check, whether it can be skipped), so a
 * blank start and a template start are asked the same way and nothing about a question lives here.
 */
export async function setupAsk(
  templates:
    | Pick<NonNullable<BuildLaneDeps['templates']>, 'setupQuestionOf'>
    | null
    | undefined,
  chatbotId: string,
  step: { id: string; label: string },
): Promise<SetupAsk> {
  const shaped = (q: {
    prompt: string;
    answers: string[];
    why?: string | null;
    hint?: string | null;
    check?: SetupCheck | null;
    skip: boolean;
    answeredBy: string;
    saved?: string | null;
  }): SetupAsk => {
    const hint = [q.why, q.hint].filter(Boolean).join(' ');
    return {
      prompt: q.prompt,
      options: [...q.answers, ...(q.skip ? [SKIP_LABEL] : [])],
      ...(hint ? { hint } : {}),
      check: q.check ?? null,
      answeredBy: q.answeredBy,
      saved: q.saved ?? null,
    };
  };
  if (step.id.startsWith('template:')) {
    const q = await templates
      ?.setupQuestionOf(chatbotId, step.id.slice('template:'.length))
      .catch(() => null);
    return shaped({
      prompt: q?.ask ?? step.label,
      answers:
        q?.kind === 'yes_no'
          ? ['Yes', 'No']
          : Array.isArray(q?.choices)
            ? q.choices
            : (q?.suggestions ?? []),
      why: q?.why,
      hint: q?.hint,
      check: q?.check ?? (q?.kind === 'phone' ? 'phone' : null),
      skip: q?.skip !== false,
      answeredBy:
        q?.kind === 'choices' && q.choices?.length
          ? `choices: ${q.choices.join(', ')}`
          : (q?.check ?? q?.kind ?? 'text'),
      saved: q?.answer,
    });
  }
  const topic = INTERVIEW_TOPICS.find((t) => t.id === step.id);
  return shaped({
    prompt: topic?.prompt ?? step.label,
    answers: topic?.suggestions ?? [],
    why: topic?.why,
    hint: topic?.hint,
    // The knowledge step has its own "add later" on the screen.
    skip: topic ? topic.skip !== false && topic.id !== 'knowledge' : false,
    answeredBy:
      topic?.id === 'language'
        ? 'languages'
        : topic?.answerStyle === 'options' && topic.suggestions?.length
          ? `choices: ${topic.suggestions.join(', ')}`
          : 'text',
  });
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  mr: 'Marathi',
  hinglish: 'Hinglish',
  'hi-latn': 'Hinglish',
};
function languageName(code: string): string {
  return LANGUAGE_NAMES[code.toLowerCase()] ?? code;
}

/** The owner text a safety_conflict refusal names, if any (SV3-10). */
function refusedField(error: unknown): string | null {
  const body =
    error && typeof error === 'object' && 'getResponse' in error
      ? (error as { getResponse(): unknown }).getResponse()
      : null;
  if (!body || typeof body !== 'object') return null;
  const b = body as { errorCode?: unknown; details?: { field?: unknown } };
  return b.errorCode === 'safety_conflict' &&
    typeof b.details?.field === 'string'
    ? b.details.field
    : null;
}

/** The refusal's own sentence (the screens show the same one), never a bare code. */
function refusalOf(error: unknown): string {
  const body =
    error && typeof error === 'object' && 'getResponse' in error
      ? (error as { getResponse(): unknown }).getResponse()
      : null;
  const message =
    body && typeof body === 'object'
      ? (body as { message?: unknown }).message
      : null;
  const text = Array.isArray(message) ? message.join(' ') : message;
  return typeof text === 'string' && /\s/.test(text.trim())
    ? text.trim()
    : 'something went wrong on our side. Try again in a minute, or open Go live on the Safety screen.';
}
