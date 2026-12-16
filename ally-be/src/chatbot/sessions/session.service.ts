import { UNNAMED_ORG, withOrgName } from '../../bot-draft/name-placeholders';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { LoggerService } from '../../logger/logger.service';
import { RedisService } from '../../redis/service/redis.service';
import { SafetyPackId } from '../../bot-draft/enum/bot-draft.enum';
import type {
  AgentRunResponse,
  AgentSessionBlock,
  AgentSessionStep,
} from '../../ai/dto/knowledge.dto';
import { WaHandledBy } from '../../whatsapp/enum/whatsapp.enum';
import type { ChatbotDecision, ChatTurn } from '../engine/chatbot-engine.types';
import { isIndiaAssistant } from '../agent-tools/list-tools';
import { fixedCrisisInformation } from '../engine/blocked-notice';
import {
  clearLanguageOf,
  ReplyLanguage,
  turnLanguageOf,
} from '../engine/reply-language';
import { practiceStepEnabled, SWITCHES, switchOn } from '../safety/switches';
import { feedbackOf } from '../feedback/feedback-asks';
import { helplineLines } from '../engine/phone-text';
import { crisisHelplines } from '../engine/crisis-helplines';
import {
  advanceSession,
  asksToRestart,
  asksToRestartMidway,
  asksAboutGoingOn,
  asksToResume,
  asksToStop,
  composeSessionBody,
  isEnded,
  moveFromMessage,
  resolveMove,
  SessionAdvance,
  SessionMove,
  SessionState,
  startSession,
  stopForCrisis,
  upcomingTexts,
  waitingStep,
} from './session-progress';
import { asPlanRisk, planRisk, planRiskReply } from './session-plan-safety';
import { PracticeModelService } from './practice-model.service';
import {
  type OutputScreenKind,
  type ScreenOutcome,
  withScreenRecord,
} from '../safety/output-screen';
import { OutputScreenService } from '../safety/output-screen.service';
import {
  asksForHint,
  asksToTryAgain,
  endsScene,
  MAX_PRACTICE_ATTEMPTS,
  PracticeState,
  practiceFor,
  startPractice,
  withLine,
  withoutPractice,
  withoutPracticeSteps,
} from './session-practice';
import { SessionResultsService } from './session-results.service';
import { ListRecordsService } from '../lists/list-records.service';
import {
  leftSessionLine,
  libraryAsk,
  libraryFinishedLine,
  libraryOf,
  menuLabel,
  menuLine,
  menuPage,
  seeSessionsLabel,
  suggestedLine,
  suggestsSessions,
  type LibrarySession,
} from './session-library';
import { SessionSuggestService } from './session-suggest.service';
import {
  choiceIndexOf,
  choicesOf,
  localizedScript,
  carryTranslations,
  SessionScript,
  SessionStep,
  type SessionTranslationLanguage,
  storedSessionScript,
} from './session-script';
import {
  checkInAcceptedLine,
  checkInChoices,
  checkInDeclinedLine,
  checkInOfferLine,
  crisisLikelihoodChoices,
  crisisLikelihoodIndex,
  crisisLikelihoodQuestion,
  crisisLikelyLine,
  crisisPersonChoice,
  crisisUnlikelyLine,
  practiceChoices,
  practiceCharacterLine,
  practiceEndSceneLine,
  practiceFallbackHint,
  practiceFeedbackFailed,
  practiceFeedbackText,
  practiceHintLine,
  practiceIntroLine,
  practiceLineFailed,
  practicePausedLine,
  practiceRetryLine,
  practiceScreenedLine,
  resultsDisclosureLine,
  sessionCarryOnLine,
  sessionFinishedLine,
  sessionHelplinesLine,
  sessionNotRunningStopLine,
  sessionClosedAfterRiskLine,
  sessionSupportContactsLine,
  startAgainLabel,
} from './session-texts';

/** SS1: the purpose a session assistant has (`PurposeId.SESSION`). */
export const SESSION_PURPOSE = 'session';

/** A test chat's (Try it, a checkup) session state waits in Redis this long. */
const TEST_STATE_TTL_S = 6 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_CHECK_IN_DAYS = 7;
/** RX1 D3: at most this many Support contacts after "A helpline". */
const MAX_SUPPORT_CONTACTS = 8;

/** Stored with the session's progress; never message text. */
export interface StoredSessionState extends SessionState {
  /** S8: the crisis reply asked how likely they are to reach out; the next tap answers it. */
  crisisFollowUp?: 'asked' | 'answered';
  /**
   * RX1 D1: the language the session last went on in. A message with no language of its own (a
   * rating, a button, "ok") keeps it, so the steps don't switch language on a tap.
   */
  language?: ReplyLanguage;
}

interface Base {
  /** The script as the person reads it (RX1 D1: its stored translation, when there is one). */
  script: SessionScript;
  /** RX1 D1: the script as written, when `script` is a translation of it. */
  written?: SessionScript;
  conversationId: string;
  language: ReplyLanguage;
  /**
   * Good Bots phase 5: the bot's sessions, when it has more than one (`session-library.ts`). Its
   * end offers the menu in place of Start again. Absent for a library of one, which runs as SS1.
   */
  library?: LibrarySession[];
}

/** One turn of a session assistant, as the engine handles it. */
export type PreparedSession =
  | (Base & {
      /** In a session, or starting one: the run gets the session block. */
      mode: 'running';
      state: StoredSessionState | null;
      step: SessionStep | null;
      fromCode: { move: SessionMove; rating?: number } | null;
      request: AgentSessionBlock;
      /** S8: the waiting step's question with the person's answer, for a second crisis check. */
      crisisContext: string | null;
    })
  | (Base & {
      /** The session ended: the run answers with no session block, and Start again is offered. */
      mode: 'ended';
      state: StoredSessionState;
    })
  | (Base & {
      /**
       * Good Bots phase 5: the waiting step is a practice step. Answered by `practiceTurn`, once
       * the crisis check cleared the message; never by the run, so never from documents.
       */
      mode: 'practice';
      state: StoredSessionState;
      step: SessionStep;
    })
  | (Base & {
      /** A tap code answers alone (the check-in's yes or no, the crisis follow-up). */
      mode: 'tap';
      state: StoredSessionState;
      decision: ChatbotDecision;
      /** The crisis lines go with it. */
      crisisInformation: boolean;
    })
  | {
      /**
       * Good Bots phase 5, Session library: the menu (MENU, a More row, See sessions), answered in
       * code with no run once the crisis verdict is in, like a tap. TE1 findings: also "stop"
       * before any session started, which needs no session state. MENU part-way through a
       * session has already ended it, with its takeaway and safety step.
       */
      mode: 'menu';
      conversationId: string;
      language: ReplyLanguage;
      decision: ChatbotDecision;
    }
  | {
      /**
       * Good Bots phase 5, Session library: no session is running. The run answers with no
       * session block; the reply then carries the menu, or sessions suggested from what they wrote.
       */
      mode: 'library';
      conversationId: string;
      language: ReplyLanguage;
      library: LibrarySession[];
      /** No reply yet in this chat: the whole menu goes with the answer. */
      first: boolean;
      /** The owner turned on suggestions from what a person writes. */
      suggest: boolean;
      /** A crisis happened in this chat: no menu, no suggestion, no session starts. */
      quiet: boolean;
    };

/** How `route` hands a library turn back to `prepare`. */
type Routed =
  | { kind: 'prepared'; prepared: PreparedSession }
  /** A session picked from the menu: SS1 starts it afresh. */
  | { kind: 'start'; script: SessionScript }
  /** The turn belongs to this session: a step's answer, its taps, or Start again. */
  | { kind: 'session'; script: SessionScript };

/**
 * SS1 S4 to S10: guided single sessions in the engine. Every method is a no-op for an assistant
 * that isn't a session assistant with `ASSISTANT_SESSIONS_ENABLED` on: `prepare` returns null
 * before reading anything, and the engine then runs exactly as before.
 */
@Injectable()
export class SessionService {
  private readonly logger = LoggerService.getInstance(SessionService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly results?: SessionResultsService,
    // Good Bots phase 5: the session library's suggestion. Optional: without it none is made.
    @Optional() private readonly suggester?: SessionSuggestService,
    // Good Bots phase 5: the practice step's model calls. Without it a practice line fails kindly.
    @Optional() private readonly practice?: PracticeModelService,
    // Good Bots phase 5: the output screen every practice line passes. Without it every line fails
    // closed: a practice line is never sent unscreened.
    @Optional() private readonly outputScreen?: OutputScreenService,
    // RX1 D3: "A helpline" also lists the bot's Support contacts. Without it, only the numbers.
    @Optional() private readonly lists?: ListRecordsService,
  ) {}

  /** Whether guided sessions are switched on for this platform. */
  enabled(): boolean {
    return switchOn(this.config, SWITCHES.sessions);
  }

  private crisisOn(): boolean {
    return switchOn(this.config, SWITCHES.sessionCrisis);
  }

  private checkInOn(): boolean {
    return switchOn(this.config, SWITCHES.sessionCheckIn);
  }

  /**
   * The script this turn's assistant runs, or null for every other assistant. Reads nothing. With
   * the practice switch off, a stored practice step is skipped (`withoutPracticeSteps`, as `libraryFor` does).
   */
  scriptFor(turn: Pick<ChatTurn, 'chatbot'>): SessionScript | null {
    if (!this.enabled()) return null;
    if (turn.chatbot?.purpose !== SESSION_PURPOSE) return null;
    const stored = storedSessionScript(
      (turn.chatbot.settings as { session?: unknown } | null)?.session,
    );
    const script = stored ? named(stored, turn.chatbot.name) : null;
    return script && !practiceStepEnabled()
      ? withoutPracticeSteps(script)
      : script;
  }

  /**
   * Good Bots phase 1: the step a person is part-way through on this assistant, or null when they
   * have no session open (none started, finished, stopped, or stopped by a crisis). STOP and START
   * on WhatsApp read it, so a session paused by STOP carries on where it was.
   */
  async inProgress(
    chatbot: Pick<ChatTurn['chatbot'], 'purpose' | 'settings'>,
    conversationId: string,
  ): Promise<{ script: SessionScript; step: SessionStep } | null> {
    const library = this.libraryFor({ chatbot } as Pick<ChatTurn, 'chatbot'>);
    if (!library.length) return null;
    const state = await this.load(conversationId);
    // Good Bots phase 5: whichever of its sessions this chat is part-way through.
    const script = state
      ? library.find((s) => s.id === state.key)?.script
      : undefined;
    if (!state || !script || isEnded(state)) return null;
    const step = waitingStep(script, state);
    return step ? { script, step } : null;
  }

  /**
   * Good Bots phase 5: the sessions this turn's assistant runs, in menu order (`session-library.ts`).
   * Its own session alone is a library of one; empty for every other assistant. Reads nothing.
   */
  libraryFor(turn: Pick<ChatTurn, 'chatbot'>): LibrarySession[] {
    if (!this.enabled()) return [];
    if (turn.chatbot?.purpose !== SESSION_PURPOSE) return [];
    // RX1 D2: `{name}` from the bot's current name, so the welcome follows a rename.
    const library = libraryOf(turn.chatbot.settings as never).map((s) => ({
      ...s,
      script: named(s.script, turn.chatbot.name),
    }));
    // With the practice switch off, a stored practice step is skipped in every session it is in.
    return practiceStepEnabled()
      ? library
      : library.map((s) => ({ ...s, script: withoutPracticeSteps(s.script) }));
  }

  /** What this turn is in its session. Null: not a session assistant, and nothing changes. */
  async prepare(turn: ChatTurn): Promise<PreparedSession | null> {
    const library = this.libraryFor(turn);
    const conversationId = turn.conversationId;
    if (!library.length || !conversationId) return null;
    let stored = await this.load(conversationId);
    const language = sessionLanguage(turn, stored);
    // A library of one runs its one session exactly as SS1 always has.
    let script = library[0].script;
    const several = library.length > 1 ? library : undefined;
    if (several) {
      const routed = await this.route(turn, several, stored, language);
      if (routed.kind === 'prepared') return routed.prepared;
      script = routed.script;
      if (routed.kind === 'start') stored = null;
    }
    let state = stored && stored.key === script.key ? stored : null;
    // RX1 D1: the script as the person reads it, from its stored Hindi or Hinglish version when
    // there is a current one (in code, the same words every time). The script as written keeps
    // matching a button sent earlier in another language, by its place.
    const written = script;
    script = localizedScript(script, language, turn.chatbot?.name);
    const base: Base = {
      script,
      ...(script !== written ? { written } : {}),
      conversationId,
      language,
      ...(several ? { library: several } : {}),
    };
    const said = (turn.text ?? '').trim().toLowerCase();

    // S8: the answer to "How likely are you to contact one of these now?".
    if (state?.crisisFollowUp === 'asked') {
      const answered = crisisLikelihoodIndex(said);
      if (answered > -1) {
        const next: StoredSessionState = {
          ...state,
          crisisFollowUp: 'answered',
        };
        await this.save(conversationId, next);
        const isLikely = answered === 0;
        return {
          ...base,
          mode: 'tap',
          state: next,
          crisisInformation: !isLikely,
          decision: {
            handledBy: WaHandledBy.TEMPLATE,
            body: isLikely
              ? crisisLikelyLine(language)
              : crisisUnlikelyLine(language),
            ...(isLikely || turn.channel?.type === 'test'
              ? {}
              : {
                  sessionChoices: {
                    label: script.title,
                    options: [crisisPersonChoice(language)],
                  },
                }),
          },
        };
      }
    }

    // S10: the answer to the one check-in offered at the end.
    if (state?.checkIn === 'offered') {
      const answer = checkInAnswer(said, language);
      const saidYes = answer === 'yes';
      if (answer) {
        const next: StoredSessionState = {
          ...state,
          checkIn: saidYes ? 'accepted' : 'declined',
        };
        await this.save(conversationId, next);
        const days = script.checkIn?.days ?? DEFAULT_CHECK_IN_DAYS;
        return {
          ...base,
          mode: 'tap',
          state: next,
          crisisInformation: false,
          decision: {
            handledBy: WaHandledBy.TEMPLATE,
            body: saidYes
              ? checkInAcceptedLine(language, days)
              : checkInDeclinedLine(language),
            ...(saidYes && script.checkIn?.templateName
              ? {
                  sessionCheckIn: {
                    sessionKey: script.key,
                    days,
                    templateName: script.checkIn.templateName,
                    templateLanguage: script.checkIn.templateLanguage ?? 'en',
                  },
                }
              : {}),
          },
        };
      }
    }

    if (state && isEnded(state)) {
      // FX15 N1: asked to go on or start again after a risk reply stopped it, code says it can't
      // (with the organisation's number), so no reply can promise a restart. A crisis verdict on
      // this message still wins (`tap`).
      if (
        state.stopReason === 'crisis' &&
        (asksToRestart(turn.text) ||
          asksToRestartMidway(turn.text) ||
          asksToResume(turn.text) ||
          asksAboutGoingOn(turn.text))
      ) {
        const numbers = crisisHelplines(turn.chatbot?.settings as never);
        // SF1 (C-6): with no number of the organisation's, the national numbers, so the line
        // always says what the person can do; it said only "can't continue".
        const closed = sessionClosedAfterRiskLine(
          language,
          numbers ? { organisation: turn.chatbot?.name ?? '', numbers } : null,
        );
        return {
          ...base,
          mode: 'tap',
          state,
          crisisInformation: false,
          decision: {
            handledBy: WaHandledBy.TEMPLATE,
            body: numbers
              ? closed
              : `${closed}\n\n${fixedCrisisInformation(
                  null,
                  language,
                  isIndiaAssistant(turn.chatbot?.settings),
                )}`,
          },
        };
      }
      // A session stopped by a crisis never resumes (S8).
      if (state.stopReason === 'crisis' || !asksToRestart(turn.text)) {
        return { ...base, mode: 'ended', state };
      }
      state = null;
    }

    // TE1 findings: "start again" part-way through restarts at the welcome and the first step (it
    // was read as an answer to the waiting step). The run it leaves is counted as stopped.
    if (state && asksToRestartMidway(turn.text)) {
      const now = new Date();
      const left = advanceSession(script, state, 'stop', {}, now);
      await this.results?.record(turn.chatbot.id, script.key, left.events, now);
      state = null;
    }

    // TE1 findings (5a): "stop" before any session started (off WhatsApp, where it no longer gets
    // the opt-out line) stops nothing and starts nothing: one short line, in code.
    if (!state && asksToStop(turn.text)) {
      return {
        mode: 'menu',
        conversationId,
        language,
        decision: {
          handledBy: WaHandledBy.TEMPLATE,
          body: sessionNotRunningStopLine(language),
        },
      };
    }

    const step = state ? waitingStep(script, state) : null;
    if (state && step?.kind === 'practice') {
      return { ...base, mode: 'practice', state, step };
    }
    // TE1 findings: "continue" or "what next in the session?" part-way through gets the waiting
    // step again, as written and with its buttons, from code (the run, asked, said it didn't have
    // the next step). A crisis verdict on the message still wins (`tap`).
    if (
      state &&
      step &&
      asksToResume(turn.text) &&
      // A step whose own button says "Continue" is answered by it, as always.
      !choicesOf(step).some((c) => c.trim().toLowerCase() === said)
    ) {
      const choices = choicesOf(step);
      return {
        ...base,
        mode: 'tap',
        state,
        crisisInformation: false,
        decision: {
          handledBy: WaHandledBy.TEMPLATE,
          body: composeSessionBody(null, [
            sessionCarryOnLine(language),
            step.text,
          ]),
          ...(choices.length
            ? { sessionChoices: { label: script.title, options: choices } }
            : {}),
          retrievalMeta: {
            session: { key: script.key, step: step.id, move: 'stay' },
          },
        },
      };
    }
    const fromCode =
      state && step
        ? (moveFromMessage(step, turn.text) ??
          (choiceIndexOf(written, step.id, turn.text) >= 0
            ? { move: 'answered' as const }
            : null))
        : null;
    return {
      ...base,
      mode: 'running',
      state,
      step,
      fromCode,
      request: this.requestBlock(script, state, step, language),
      crisisContext:
        step &&
        step.kind !== 'say' &&
        this.crisisOn() &&
        turn.chatbot.safetyPack === SafetyPackId.MENTAL_HEALTH
          ? crisisContextFor(step.text, turn.text)
          : null,
    };
  }

  /**
   * Good Bots phase 5, Session library: what a turn is on a bot with more than one session.
   * - Part-way through a session, everything is that session's, except MENU: it ends the session
   *   (its takeaway and safety step, counted as stopped) and shows the menu.
   * - With no session running: MENU or See sessions shows the menu, a More row its next page, a
   *   session's name starts it through SS1, Start again restarts the last one; anything else is
   *   answered by the run with the menu or suggestions beside it (`afterLibrary`).
   * - After a crisis in this chat the library stays closed: SS1's crisis follow-up still answers,
   *   and nothing else is offered or started.
   */
  private async route(
    turn: ChatTurn,
    library: LibrarySession[],
    stored: StoredSessionState | null,
    language: ReplyLanguage,
  ): Promise<Routed> {
    const conversationId = turn.conversationId!;
    const current = stored
      ? (library.find((s) => s.id === stored.key) ?? null)
      : null;
    const idle = (quiet: boolean): Routed => ({
      kind: 'prepared',
      prepared: {
        mode: 'library',
        conversationId,
        language,
        library,
        first: !(turn.history ?? []).some((m) => m.role === 'assistant'),
        suggest: suggestsSessions(turn.chatbot.settings as never),
        quiet,
      },
    });
    if (stored && crisisIn(stored)) {
      return current && stored.crisisFollowUp === 'asked'
        ? { kind: 'session', script: current.script }
        : idle(true);
    }
    const said = (turn.text ?? '').trim().toLowerCase();
    if (
      current &&
      stored?.checkIn === 'offered' &&
      checkInAnswer(said, language)
    ) {
      return { kind: 'session', script: current.script };
    }
    const ask = libraryAsk(turn.text, library);
    if (current && stored && !isEnded(stored)) {
      if (ask?.kind !== 'menu')
        return { kind: 'session', script: current.script };
      return this.leaveForMenu(turn, library, current, stored, language);
    }
    if (ask?.kind === 'menu' || ask?.kind === 'see') {
      return this.menu(conversationId, library, 1, language, [
        menuLine(language),
      ]);
    }
    if (ask?.kind === 'page') {
      return this.menu(conversationId, library, ask.page, language, [
        menuLine(language),
      ]);
    }
    if (ask?.kind === 'pick') {
      return { kind: 'start', script: ask.session.script };
    }
    if (current && asksToRestart(turn.text)) {
      return { kind: 'session', script: current.script };
    }
    return idle(false);
  }

  /** The menu's page as a reply of its own, with `lines` above it. */
  private menu(
    conversationId: string,
    library: LibrarySession[],
    page: number,
    language: ReplyLanguage,
    lines: string[],
    meta: Record<string, unknown> = {},
  ): Routed {
    const shown = menuPage(library, page, language);
    return {
      kind: 'prepared',
      prepared: {
        mode: 'menu',
        conversationId,
        language,
        decision: {
          handledBy: WaHandledBy.TEMPLATE,
          body: composeSessionBody(null, lines),
          sessionChoices: {
            label: menuLabel(language),
            options: shown.options,
          },
          retrievalMeta: {
            ...meta,
            sessionLibrary: { menu: { page: shown.page, pages: shown.pages } },
          },
        },
      },
    };
  }

  /**
   * MENU part-way through a session: it ends as a stop does (S4: the takeaway and the safety step,
   * counted as stopped), then the menu. Saved now, as the check-in's answer is; a crisis verdict on
   * this message still wins in the engine, and `afterCrisis` closes the library.
   */
  private async leaveForMenu(
    turn: ChatTurn,
    library: LibrarySession[],
    current: LibrarySession,
    stored: StoredSessionState,
    language: ReplyLanguage,
  ): Promise<Routed> {
    const now = new Date();
    const advance = advanceSession(current.script, stored, 'stop', {}, now);
    const next: StoredSessionState = { ...stored, ...advance.state };
    await this.save(turn.conversationId!, next);
    await this.results?.record(
      turn.chatbot.id,
      current.script.key,
      advance.events,
      now,
    );
    return this.menu(
      turn.conversationId!,
      library,
      1,
      language,
      [
        leftSessionLine(language),
        ...advance.deliver.map((s) => s.text),
        menuLine(language),
      ],
      {
        session: {
          key: current.script.key,
          step: next.stepId,
          move: 'stop',
          ended: true,
        },
      },
    );
  }

  /**
   * Good Bots phase 5: up to three sessions suggested from what they wrote, when the owner turned
   * suggestions on and no crisis happened in this chat. Never rejects: a failure is null.
   */
  suggest(
    turn: ChatTurn,
    prepared: Extract<PreparedSession, { mode: 'library' }>,
  ): Promise<LibrarySession[] | null> | null {
    if (!prepared.suggest || prepared.quiet || !this.suggester) return null;
    return this.suggester
      .suggest(turn.text ?? '', prepared.library, {
        chatbotId: turn.chatbot.id,
        conversationId: prepared.conversationId,
      })
      .catch(() => null);
  }

  /**
   * Good Bots phase 5: the run's reply when no session is running on a bot with a library. Only
   * beside a calm reply the run wrote (not upset, unsure or a safeguarding message):
   * - an answer or a question back carries the sessions suggested from the message, if any;
   * - otherwise, and beside an honest "I don't have that", the chat's first reply carries the
   *   whole menu and every later one a single See sessions button.
   * Everything else is returned as it is: a crisis, a hand-over, a failed run, any reply code
   * wrote (a decline, a safer run mode, another lever's fixed reply), and every reply after a
   * crisis in this chat.
   */
  async afterLibrary(
    prepared: Extract<PreparedSession, { mode: 'library' }>,
    decided: ChatbotDecision,
    {
      suggested,
      calm,
    }: { suggested?: Promise<LibrarySession[] | null> | null; calm: boolean },
  ): Promise<ChatbotDecision> {
    const wrote =
      decided.handledBy === WaHandledBy.RAG ||
      decided.handledBy === WaHandledBy.CLARIFIED;
    if (
      !calm ||
      prepared.quiet ||
      !composable(decided) ||
      !(wrote || decided.handledBy === WaHandledBy.DECLINED)
    ) {
      return decided;
    }
    const { language, library } = prepared;
    const picks = wrote && suggested ? await suggested.catch(() => null) : null;
    if (picks?.length) {
      return {
        ...decided,
        body: composeSessionBody(decided.body, [
          suggestedLine(language, picks.length),
        ]),
        sessionChoices: {
          label: menuLabel(language),
          options: picks.map((s) => s.title),
        },
        retrievalMeta: {
          ...(decided.retrievalMeta ?? {}),
          sessionLibrary: { suggested: picks.map((s) => s.id) },
        },
      };
    }
    if (!prepared.first) {
      return {
        ...decided,
        sessionChoices: {
          label: menuLabel(language),
          options: [seeSessionsLabel(language)],
        },
      };
    }
    const shown = menuPage(library, 1, language);
    return {
      ...decided,
      body: composeSessionBody(decided.body, [menuLine(language)]),
      sessionChoices: { label: menuLabel(language), options: shown.options },
      retrievalMeta: {
        ...(decided.retrievalMeta ?? {}),
        sessionLibrary: { menu: { page: shown.page, pages: shown.pages } },
      },
    };
  }

  /** What the run is told about the session (`AgentRunRequest.session`). */
  requestBlock(
    script: SessionScript,
    state: SessionState | null,
    step: SessionStep | null,
    language: ReplyLanguage,
  ): AgentSessionBlock {
    const waiting = script.steps.filter(
      (s) => s.kind !== 'say' && s.kind !== 'safety',
    );
    const renderIn = differentLanguage(script.language, language);
    const upcoming = renderIn
      ? upcomingTexts(script, state).join('\n\n').slice(0, 2000)
      : '';
    return {
      title: script.title,
      language: script.language,
      starting: !state,
      step: step && step.kind !== 'practice' ? toAgentStep(step) : null,
      position: {
        index: step ? waiting.findIndex((s) => s.id === step.id) + 1 : 0,
        total: waiting.length,
      },
      ...(renderIn && upcoming
        ? { upcoming_text: upcoming, render_in: renderIn }
        : {}),
    };
  }

  /**
   * The reply for a session turn: what the run said, then each step code delivers, as written.
   * A crisis, a hand-over, a failed run or a blocked turn is returned as it is, and the session
   * waits where it was. `crisisInformation`: a plan that names self-harm also gets the crisis lines.
   */
  async compose(
    turn: ChatTurn,
    prepared: Extract<PreparedSession, { mode: 'running' }>,
    decided: ChatbotDecision,
    response: Pick<AgentRunResponse, 'session'> | null,
  ): Promise<{
    decision: ChatbotDecision;
    crisisInformation: boolean;
    /** RX1 D5: the message answered or skipped the waiting step (not a side question). */
    answersStep: boolean;
  }> {
    if (!composable(decided)) {
      return {
        decision: decided,
        crisisInformation: false,
        answersStep: false,
      };
    }
    const { script, state, step, language } = prepared;
    const model = response?.session ?? null;
    const now = new Date();
    let advance: SessionAdvance;
    let move: SessionMove = 'answered';
    if (!state) {
      advance = startSession(script, now);
    } else if (!step) {
      advance = advanceSession(script, state, 'answered', {}, now);
    } else {
      const resolved = resolveMove(step, prepared.fromCode, model);
      move = resolved.move;
      if (step.kind === 'plan' && move === 'answered') {
        // FX15 N2: the word list, and the step's own reading of the plan in any language.
        const risk =
          planRisk(
            turn.text,
            model?.plan?.what,
            model?.plan?.when,
            model?.plan?.where,
          ) ?? asPlanRisk(model?.plan?.risk);
        if (risk) {
          // S6: the step stays open; the person is asked, kindly, for another small step.
          return {
            decision: {
              ...decided,
              body: planRiskReply(risk, language),
              citations: [],
              unanswered: undefined,
              retrievalMeta: {
                ...(decided.retrievalMeta ?? {}),
                session: { key: script.key, step: step.id, plan_risk: risk },
              },
            },
            crisisInformation: risk === 'self_harm',
            answersStep: false,
          };
        }
      }
      advance = advanceSession(
        script,
        state,
        move,
        { rating: resolved.rating },
        now,
      );
    }

    const translated =
      prepared.request.render_in &&
      (move === 'answered' || move === 'skip') &&
      model?.next_text?.trim()
        ? [model.next_text.trim()]
        : null;
    const delivered = translated ?? advance.deliver.map((s) => s.text);
    const lines: string[] = [];
    if (!state && this.results?.enabled()) {
      lines.push(resultsDisclosureLine(language));
    }
    // TE1 findings: a person who picks a helpline is given the ones the owner entered, before the
    // steps go on. Not a crisis reply: the "who could you talk to" choice of any session.
    // RX1 D3: read from the bot's own store (the one crisis replies read; a bot made through the
    // copilot has no channel copy), and the people in its Support contacts list follow them.
    if (
      step &&
      move === 'answered' &&
      picksHelpline(step, turn.text, prepared.written)
    ) {
      const helplines = helplineLines(
        (turn.chatbot.settings as { helplineNumbers?: string } | null)
          ?.helplineNumbers || turn.settings?.helplineNumbers,
      );
      if (helplines) lines.push(sessionHelplinesLine(language, helplines));
      const contacts = await this.supportContacts(turn.chatbot.id);
      if (contacts.length) {
        lines.push(sessionSupportContactsLine(language, contacts));
      }
    }
    const tail = this.tail(
      turn,
      script,
      language,
      state,
      advance,
      delivered,
      prepared.library,
    );
    lines.push(...tail.lines);
    const next = tail.next;
    let choices = tail.choices;
    const label = tail.label;
    if (!tail.ended && !advance.waiting && step && move === 'stay') {
      choices = choicesOf(step);
    }

    await this.save(prepared.conversationId, { ...next, language });
    await this.results?.record(
      turn.chatbot.id,
      script.key,
      advance.events,
      now,
    );

    // RX1 D4: a message that answers (or skips) the waiting step is the person's answer, never a
    // question the documents missed. "What will you say first?" asks for a draft that usually ends
    // in "?": the run declined it, and the next step opened with the decline and the draft was
    // filed as unanswered. The decline is dropped and nothing is filed; code's steps go out alone.
    // Only a message that stays on the step (a real side question) may be declined and filed.
    const answeredStep =
      Boolean(step) &&
      (move === 'answered' || move === 'skip') &&
      decided.handledBy === WaHandledBy.DECLINED;
    const reply: ChatbotDecision = answeredStep
      ? {
          ...decided,
          handledBy: WaHandledBy.TEMPLATE,
          body: '',
          citations: [],
          unanswered: undefined,
        }
      : decided;
    const body =
      move === 'stay' ? reply.body : composeSessionBody(reply.body, lines);
    return {
      decision: {
        ...reply,
        body,
        ...(choices.length
          ? { sessionChoices: { label, options: choices } }
          : {}),
        retrievalMeta: {
          ...(reply.retrievalMeta ?? {}),
          session: {
            key: script.key,
            step: next.stepId,
            move,
            ...(isEnded(next) ? { ended: true } : {}),
            ...(answeredStep ? { declineDropped: true } : {}),
          },
        },
      },
      crisisInformation: false,
      answersStep: Boolean(step) && (move === 'answered' || move === 'skip'),
    };
  }

  /**
   * What follows the steps an advance delivers: the practice step's how-it-works line when one is
   * now waiting, or the end of the session (the finished line, then the check-in offer or Start
   * again). A practice that is over leaves nothing behind in the state.
   */
  private tail(
    turn: ChatTurn,
    script: SessionScript,
    language: ReplyLanguage,
    before: StoredSessionState | null,
    advance: SessionAdvance,
    delivered: string[],
    library?: LibrarySession[],
  ): {
    lines: string[];
    next: StoredSessionState;
    choices: string[];
    label: string;
    ended: boolean;
  } {
    const lines = [...delivered];
    let next: StoredSessionState = withoutPractice({
      ...(before ?? {}),
      ...advance.state,
    });
    let choices: string[] = [];
    let label = script.title;
    const ended = isEnded(advance.state) && !isEnded(before);
    const waiting = advance.waiting;
    if (ended) {
      lines.push(
        library ? libraryFinishedLine(language) : sessionFinishedLine(language),
      );
      const offer =
        Boolean(advance.state.finishedAt) &&
        script.checkIn?.offer === true &&
        this.checkInOn() &&
        turn.channel?.type === 'whatsapp' &&
        Boolean(turn.contactId);
      if (offer) {
        const days = script.checkIn?.days ?? DEFAULT_CHECK_IN_DAYS;
        lines.push(checkInOfferLine(language, days));
        next = { ...next, checkIn: 'offered' };
        choices = [...checkInChoices(language)];
      } else if (library) {
        // Good Bots phase 5: the menu in place of Start again (FP-1363: a choice at the end).
        // When the bot asks "Was this helpful?" after a session, one See sessions button, so its
        // two buttons still fit beside it as they do beside Start again.
        choices = feedbackOf(turn.chatbot.settings)?.afterASession
          ? [seeSessionsLabel(language)]
          : menuPage(library, 1, language).options;
        label = menuLabel(language);
      } else {
        choices = [startAgainLabel(language)];
      }
    } else if (waiting?.kind === 'practice') {
      // Its setup line was delivered as written; code says how the practice works.
      if (advance.deliver.some((s) => s.id === waiting.id)) {
        lines.push(
          practiceIntroLine(
            language,
            waiting.character!.name,
            waiting.turns ?? 0,
          ),
        );
      }
      next = { ...next, practice: practiceFor(before?.practice, waiting) };
    } else if (waiting) {
      choices = choicesOf(waiting);
    }
    return { lines, next, choices, label, ended };
  }

  /**
   * Good Bots phase 5: one message in a practice step. The engine calls it only after the crisis
   * check cleared the message (a crisis ends the practice with the crisis reply, as anywhere), and
   * never runs the agent for it, so nothing is answered from documents. `pause`: the check found
   * the person upset (or couldn't judge an emotional message), so the scene stops here, out of the
   * role, with no feedback.
   *
   * In a scene: HINT is a one-line hint (not a turn); END ends the scene; STOP stops the session
   * and SKIP leaves the practice, as on any step; anything else is the person's line, and the
   * character answers, labelled as role-play. After the last turn or END: the end-scene check, the
   * feedback, then Try again (a new snag, up to three scenes) or Continue.
   *
   * Every line a model writes here (the character's, a hint, the feedback) passes the output screen
   * before it is sent, on every bot: a practice step runs only with the screen on
   * (`practiceStepEnabled`). A flagged character line ends the scene out of the role, with no
   * feedback, and its lines are dropped, as a pause does; a character line the screen couldn't
   * check is treated as one that couldn't be written (the turn stays open). A hint or feedback that
   * is flagged or unchecked becomes the fixed one. The verdict is recorded in
   * `retrievalMeta.outputScreen`; the engine adds the crisis information for a self-harm category.
   */
  async practiceTurn(
    turn: ChatTurn,
    prepared: Extract<PreparedSession, { mode: 'practice' }>,
    { pause = false }: { pause?: boolean } = {},
  ): Promise<ChatbotDecision> {
    const { script, state, step, language, conversationId } = prepared;
    const name = step.character!.name;
    const practice = practiceFor(state.practice, step);
    const said = (turn.text ?? '').trim();
    const reply = (
      body: string,
      next: StoredSessionState,
      choices: string[] = [],
      meta: Record<string, unknown> = {},
      label = script.title,
    ): ChatbotDecision => ({
      handledBy: WaHandledBy.TEMPLATE,
      body,
      ...(choices.length
        ? { sessionChoices: { label, options: choices } }
        : {}),
      retrievalMeta: {
        session: {
          key: script.key,
          step: next.stepId,
          practice: {
            phase: next.practice?.phase ?? null,
            attempt: practice.attempt,
            turn: next.practice?.turn ?? practice.turn,
            ...meta,
          },
          ...(isEnded(next) ? { ended: true } : {}),
        },
      },
    });
    const saveWith = async (next: PracticeState) => {
      const stored: StoredSessionState = { ...state, practice: next };
      await this.save(conversationId, stored);
      return stored;
    };
    const ask = (lines = practice.lines) => ({
      step,
      attempt: practice.attempt,
      lines,
      language,
      chatbotId: turn.chatbot.id,
    });
    /** The output screen on one practice text; with no screen, it fails closed. */
    const screen = (
      text: string,
      kind: OutputScreenKind,
    ): Promise<ScreenOutcome> =>
      this.outputScreen
        ? this.outputScreen.screen({
            chatbotId: turn.chatbot.id,
            text,
            message: said,
            kind,
          })
        : Promise.resolve({ verdict: 'failed', reason: 'unavailable' });
    /** The session moves on from the practice step: Continue, SKIP or STOP. */
    const moveOn = async (move: SessionMove): Promise<ChatbotDecision> => {
      const now = new Date();
      const advance = advanceSession(script, state, move, {}, now);
      const tail = this.tail(
        turn,
        script,
        language,
        state,
        advance,
        advance.deliver.map((s) => s.text),
        prepared.library,
      );
      await this.save(conversationId, tail.next);
      await this.results?.record(
        turn.chatbot.id,
        script.key,
        advance.events,
        now,
      );
      return reply(
        composeSessionBody(null, tail.lines),
        tail.next,
        tail.choices,
        { move },
        tail.label,
      );
    };
    /** The scene is over: the end-scene check and the feedback (unless paused), then the choice. */
    const endScene = async (
      lines: string[],
      scene: PracticeState,
      { feedback = true }: { feedback?: boolean } = {},
    ): Promise<ChatbotDecision> => {
      const body = [...lines];
      let checked: ScreenOutcome | null = null;
      if (feedback) {
        body.push(practiceEndSceneLine(language, name));
        const written = await this.practice?.feedback(ask(scene.lines));
        const text = written ? practiceFeedbackText(language, written) : null;
        checked = text ? await screen(text, 'feedback') : null;
        body.push(
          text && checked?.verdict === 'safe'
            ? text
            : practiceFeedbackFailed(language),
        );
      }
      const next = await saveWith({ ...scene, phase: 'feedback', lines: [] });
      const [again, carryOn] = practiceChoices(language);
      return withScreenRecord(
        reply(
          composeSessionBody(null, body),
          next,
          scene.attempt < MAX_PRACTICE_ATTEMPTS ? [again, carryOn] : [carryOn],
          { ended: true, feedback },
        ),
        checked,
        'feedback',
      );
    };

    if (pause) {
      // Out of the role at once; no feedback is asked for an upset person.
      return endScene([practicePausedLine(language, name)], practice, {
        feedback: false,
      });
    }

    if (practice.phase === 'feedback') {
      const [again] = practiceChoices(language);
      if (
        asksToTryAgain(said, again) &&
        practice.attempt < MAX_PRACTICE_ATTEMPTS
      ) {
        const next = await saveWith(startPractice(step, practice.attempt + 1));
        return reply(practiceRetryLine(language, name), next);
      }
      const typed = moveFromMessage(step, said);
      return moveOn(typed?.move === 'stop' ? 'stop' : 'answered');
    }

    if (asksForHint(said)) {
      const written = await this.practice?.hint(ask());
      const checked = written
        ? await screen(practiceHintLine(language, written), 'hint')
        : null;
      const hint =
        written && checked?.verdict === 'safe'
          ? written
          : practiceFallbackHint(language);
      return withScreenRecord(
        reply(practiceHintLine(language, hint), state, [], { hint: true }),
        checked,
        'hint',
      );
    }
    if (endsScene(said)) {
      // Nothing said yet: there is nothing to give feedback on, so the session goes on.
      return practice.turn ? endScene([], practice) : moveOn('answered');
    }
    const typed = moveFromMessage(step, said);
    if (typed?.move === 'stop' || typed?.move === 'skip') {
      return moveOn(typed.move);
    }

    const heard = withLine(practice, { who: 'person', text: said });
    const line = await this.practice?.characterLine(ask(heard.lines));
    if (!line) {
      // The turn isn't counted, and nothing of it is kept.
      return reply(practiceLineFailed(language), state, [], { failed: true });
    }
    const shown = practiceCharacterLine(language, name, line);
    const checked = await screen(shown, 'character');
    if (checked.verdict === 'failed') {
      // Unchecked is unsent: as a line that couldn't be written, the turn isn't counted.
      return withScreenRecord(
        reply(practiceLineFailed(language), state, [], { failed: true }),
        checked,
        'character',
      );
    }
    if (checked.verdict === 'flagged') {
      // Out of the role at once, with no feedback; the scene's lines go, as after a pause.
      return withScreenRecord(
        await endScene([practiceScreenedLine(language, name)], practice, {
          feedback: false,
        }),
        checked,
        'character',
      );
    }
    const scene: PracticeState = {
      ...withLine(heard, { who: 'character', text: line }),
      turn: practice.turn + 1,
    };
    if (scene.turn >= (step.turns ?? 0)) {
      return withScreenRecord(
        await endScene([shown], scene),
        checked,
        'character',
      );
    }
    const next = await saveWith(scene);
    return withScreenRecord(reply(shown, next), checked, 'character');
  }

  /** After a session ended: the run's reply, with Start again unless a crisis stopped it. */
  afterEnded(
    prepared: Extract<PreparedSession, { mode: 'ended' }>,
    decided: ChatbotDecision,
  ): ChatbotDecision {
    if (!composable(decided) || prepared.state.stopReason === 'crisis') {
      return decided;
    }
    return {
      ...decided,
      sessionChoices: {
        label: prepared.script.title,
        options: [startAgainLabel(prepared.language)],
      },
    };
  }

  /**
   * After a crisis reply on a session assistant (S8): its session stops for good. With the session
   * crisis switch on, a Mental health assistant also asks how likely the person is to reach out,
   * with three taps (and Talk to a person where a person can be reached).
   */
  async afterCrisis(
    turn: ChatTurn,
    decision: ChatbotDecision,
  ): Promise<ChatbotDecision> {
    if (decision.handledBy !== WaHandledBy.CRISIS) return decision;
    const library = this.libraryFor(turn);
    if (!library.length || !turn.conversationId) return decision;
    try {
      const stored = await this.load(turn.conversationId);
      // Good Bots phase 5: the session this chat is in, or (none) its library's first, so the
      // library stays closed for the rest of the chat. A library of one is SS1's own script.
      const script =
        (stored && library.find((s) => s.id === stored.key)?.script) ??
        library[0].script;
      const now = new Date();
      const running = stored && stored.key === script.key ? stored : null;
      const stopped = running
        ? stopForCrisis(running, now)
        : {
            state: {
              key: script.key,
              stepId: script.steps[script.steps.length - 1].id,
              startedAt: now.toISOString(),
              stoppedAt: now.toISOString(),
              stopReason: 'crisis' as const,
            },
            events: [],
          };
      // SF1 (C-5): "How likely are you to contact one of these now?" is for the writer's own risk.
      // After a child-protection, violence or someone-else reply it was asked of a parent about a
      // reply that wasn't about them. A keyword crisis reply (no table decision) is the writer's own.
      const family = turn.risk?.decision?.family;
      const asks =
        this.crisisOn() &&
        turn.chatbot.safetyPack === SafetyPackId.MENTAL_HEALTH &&
        (!family || SELF_DIRECTED.has(family));
      await this.save(turn.conversationId, {
        ...stopped.state,
        ...(asks ? { crisisFollowUp: 'asked' as const } : {}),
      });
      await this.results?.record(
        turn.chatbot.id,
        script.key,
        stopped.events,
        now,
      );
      if (!asks) return decision;
      // SF1 (C-6): the session's language, as every other session line; not this one message's.
      const language = sessionLanguage(turn, stored);
      return {
        ...decision,
        body: `${decision.body.trim()}\n\n${crisisLikelihoodQuestion(language)}`,
        sessionChoices: {
          label: script.title,
          options: [...crisisLikelihoodChoices(language)],
          crisis: true,
        },
      };
    } catch (error) {
      this.logger.warn(
        `Could not stop the session after a crisis on chatbot ${turn.chatbot.id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return decision;
    }
  }

  /**
   * RX1 D3: the bot's Support contacts, one line each (name, what they help with, phone, hours),
   * read as the agent's own tool reads them, so an example entry the owner never changed is left
   * out. Never rejects: a bot without the list, or a failed read, has none.
   */
  private async supportContacts(chatbotId: string): Promise<string[]> {
    if (!this.lists) return [];
    try {
      const { records } = await this.lists.query(
        chatbotId,
        'support_contacts',
        { kind: 'agent', runId: 'session' },
        { limit: MAX_SUPPORT_CONTACTS },
      );
      return records.flatMap((r) => {
        const value = (key: string) =>
          typeof r.data?.[key] === 'string' ? String(r.data[key]).trim() : '';
        const name = value('name');
        if (!name) return [];
        const helps = value('helps_with');
        const reach = [value('phone'), value('hours')].filter(Boolean);
        return [
          `${name}${helps ? ` (${helps})` : ''}${reach.length ? `: ${reach.join(', ')}` : ''}`,
        ];
      });
    } catch {
      return [];
    }
  }

  // ── state ──────────────────────────────────────────────────────────────

  async load(conversationId: string): Promise<StoredSessionState | null> {
    try {
      if (UUID.test(conversationId)) {
        const rows: { session: StoredSessionState | null }[] =
          await this.dataSource.query(
            `SELECT metadata -> 'session' AS session FROM chatbot_conversations WHERE id = $1`,
            [conversationId],
          );
        return rows?.[0]?.session ?? null;
      }
      const raw = await this.redis?.get(stateKey(conversationId));
      return raw ? (JSON.parse(String(raw)) as StoredSessionState) : null;
    } catch (error) {
      this.logger.warn(
        `Could not read session progress for ${conversationId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return null;
    }
  }

  async save(conversationId: string, state: StoredSessionState): Promise<void> {
    try {
      if (UUID.test(conversationId)) {
        await this.dataSource.query(
          `UPDATE chatbot_conversations
              SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('session', $2::jsonb),
                  "updatedAt" = now()
            WHERE id = $1`,
          [conversationId, JSON.stringify(state)],
        );
        return;
      }
      await this.redis?.set(
        stateKey(conversationId),
        JSON.stringify(state),
        TEST_STATE_TTL_S,
      );
    } catch (error) {
      this.logger.warn(
        `Could not save session progress for ${conversationId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }
}

const stateKey = (conversationId: string) => `ss1:session:${conversationId}`;

/** A crisis happened in this chat: its session stopped for it (S8). */
const crisisIn = (state: StoredSessionState): boolean =>
  state.stopReason === 'crisis' || Boolean(state.crisisFollowUp);

/** S10: what a message says to "Shall I check in?", if it answers it. */
function checkInAnswer(
  said: string,
  language: ReplyLanguage,
): 'yes' | 'no' | null {
  const [yes, no] = checkInChoices(language).map((c) => c.toLowerCase());
  if (said === yes || /^(yes|yeah|ok|okay|haan|han|हाँ|हां)\b/i.test(said)) {
    return 'yes';
  }
  if (said === no || /^(no|nahi|nahin|नहीं)\b/i.test(said)) return 'no';
  return null;
}

const HELPLINE = /helpline|हेल्पलाइन/i;

/**
 * TE1 findings: the person picked a helpline at a step that offers one as a choice (tapped, or
 * typed with the word in it). Read from the step's own choices, so it holds for any session.
 */
export function picksHelpline(
  step: SessionStep,
  said: string | null | undefined,
  written?: SessionScript,
): boolean {
  // RX1 D1: a button of a translated step is the script's button at the same place.
  if (written) {
    const at = choiceIndexOf(written, step.id, said);
    const original = written.steps.find((s) => s.id === step.id)?.choices?.[at];
    if (at >= 0 && original && HELPLINE.test(original)) return true;
  }
  if (!choicesOf(step).some((c) => HELPLINE.test(c))) return false;
  return HELPLINE.test(said ?? '');
}

/** A reply the session adds to: an answer, a decline or a question back. */
function composable(decided: ChatbotDecision): boolean {
  return (
    decided.handledBy !== WaHandledBy.CRISIS &&
    decided.handledBy !== WaHandledBy.HANDOVER &&
    decided.handledBy !== WaHandledBy.ERROR &&
    !decided.blocked &&
    !decided.off &&
    !decided.limited
  );
}

function toAgentStep(step: SessionStep): AgentSessionStep {
  return {
    id: step.id,
    // Never a practice step: `requestBlock` sends none to the run.
    kind: step.kind as AgentSessionStep['kind'],
    text: step.text,
    ...(choicesOf(step).length ? { choices: choicesOf(step) } : {}),
    ...(step.fields ? { fields: step.fields } : {}),
  };
}

/** The person's language when it differs from the script's (`hi`, `hi-latn`), else null. */
/**
 * SS1 S8: what the second crisis check reads: the step's question with the person's answer, so
 * "1" to "How hopeful do you feel?" is judged as the answer it is. `session-crisis-cases.json`
 * is written in this shape, so the classifier is tested on exactly what it is sent.
 */
/** SF1: the families that are the writer's own risk, after which the likelihood question is asked. */
const SELF_DIRECTED: ReadonlySet<string> = new Set([
  'crisis',
  'crisis_followup',
]);

export function crisisContextFor(
  question: string,
  answer: string | null | undefined,
): string {
  return `Question: ${question}\nAnswer: ${answer ?? ''}`;
}

export function differentLanguage(
  scriptLanguage: string,
  person: ReplyLanguage,
): ReplyLanguage | null {
  const tag = scriptLanguage.toLowerCase();
  const script = tag.split('-')[0];
  if (person === 'en') return script === 'en' ? null : 'en';
  if (person === 'hi') return script === 'hi' ? null : 'hi';
  // Hinglish reads an English script well enough, and a Hindi one is rendered. RX1 D1: a stored
  // Hinglish version is already theirs.
  return script === 'en' || tag === 'hi-latn' ? null : 'hi-latn';
}

/**
 * RX1 D1: the language a session turn goes on in. A message that says which (Devanagari, Hinglish
 * or English words) decides; one that doesn't (a rating, a button, "ok") keeps the session's.
 */
function sessionLanguage(
  turn: Pick<ChatTurn, 'text' | 'language' | 'history'>,
  stored: StoredSessionState | null,
): ReplyLanguage {
  // SF1 (C-6): only a message that says its language clearly changes it ("what next" doesn't).
  const own = clearLanguageOf(turn.text ?? '');
  if (own) return own;
  if (stored?.language) return stored.language;
  return turnLanguageOf(turn);
}

/**
 * RX1 D2: a script with `{name}` filled in from the bot's current name ("the organisation" while
 * it has none). Scripts installed before keep the name they were given.
 */
function named(
  script: SessionScript,
  name: string | null | undefined,
): SessionScript {
  const fill = (text: string) => withOrgName(text, name, UNNAMED_ORG);
  return carryTranslations(
    script,
    {
      ...script,
      title: fill(script.title),
      steps: script.steps.map((step) => ({ ...step, text: fill(step.text) })),
      ...(script.takeaway ? { takeaway: fill(script.takeaway) } : {}),
    },
    // The translation is named the same way, in its own language.
    (t, language) => {
      const own = (text: string) =>
        withOrgName(text, name, UNNAMED_ORGANISATION[language]);
      return {
        ...t,
        ...(t.title ? { title: own(t.title) } : {}),
        ...(t.takeaway ? { takeaway: own(t.takeaway) } : {}),
        steps: t.steps.map((step) => ({
          ...step,
          text: own(step.text),
          ...(step.choices ? { choices: step.choices.map(own) } : {}),
        })),
      };
    },
  );
}

/** FX15 N7: what `{name}` reads as in a translation while the bot has no name of its own. */
const UNNAMED_ORGANISATION: Record<SessionTranslationLanguage, string> = {
  hi: 'संस्था',
  'hi-Latn': 'sanstha',
};
