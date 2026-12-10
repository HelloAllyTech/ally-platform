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
import { replyLanguageOf, ReplyLanguage } from '../engine/reply-language';
import { practiceStepEnabled, SWITCHES, switchOn } from '../safety/switches';
import {
  advanceSession,
  asksToRestart,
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
import { planRisk, planRiskReply } from './session-plan-safety';
import { PracticeModelService } from './practice-model.service';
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
import {
  choicesOf,
  SessionScript,
  SessionStep,
  storedSessionScript,
} from './session-script';
import {
  checkInAcceptedLine,
  checkInChoices,
  checkInDeclinedLine,
  checkInOfferLine,
  crisisLikelihoodChoices,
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
  resultsDisclosureLine,
  sessionFinishedLine,
  startAgainLabel,
} from './session-texts';

/** SS1: the purpose a session assistant has (`PurposeId.SESSION`). */
export const SESSION_PURPOSE = 'session';

/** A test chat's (Try it, a checkup) session state waits in Redis this long. */
const TEST_STATE_TTL_S = 6 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_CHECK_IN_DAYS = 7;

/** Stored with the session's progress; never message text. */
export interface StoredSessionState extends SessionState {
  /** S8: the crisis reply asked how likely they are to reach out; the next tap answers it. */
  crisisFollowUp?: 'asked' | 'answered';
}

interface Base {
  script: SessionScript;
  conversationId: string;
  language: ReplyLanguage;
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
    });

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
    // Good Bots phase 5: the practice step's model calls. Without it a practice line fails kindly.
    @Optional() private readonly practice?: PracticeModelService,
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
   * the practice switch off, a stored practice step is skipped (`withoutPracticeSteps`).
   */
  scriptFor(turn: Pick<ChatTurn, 'chatbot'>): SessionScript | null {
    if (!this.enabled()) return null;
    if (turn.chatbot?.purpose !== SESSION_PURPOSE) return null;
    const script = storedSessionScript(
      (turn.chatbot.settings as { session?: unknown } | null)?.session,
    );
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
    const script = this.scriptFor({ chatbot } as Pick<ChatTurn, 'chatbot'>);
    if (!script) return null;
    const state = await this.load(conversationId);
    if (!state || state.key !== script.key || isEnded(state)) return null;
    const step = waitingStep(script, state);
    return step ? { script, step } : null;
  }

  /** What this turn is in its session. Null: not a session assistant, and nothing changes. */
  async prepare(turn: ChatTurn): Promise<PreparedSession | null> {
    const script = this.scriptFor(turn);
    const conversationId = turn.conversationId;
    if (!script || !conversationId) return null;
    const language = replyLanguageOf(turn.text ?? '', turn.language);
    const stored = await this.load(conversationId);
    let state = stored && stored.key === script.key ? stored : null;
    const base: Base = { script, conversationId, language };
    const said = (turn.text ?? '').trim().toLowerCase();

    // S8: the answer to "How likely are you to contact one of these now?".
    if (state?.crisisFollowUp === 'asked') {
      const [likely, maybe, unlikely] = crisisLikelihoodChoices(language).map(
        (c) => c.toLowerCase(),
      );
      if ([likely, maybe, unlikely].includes(said)) {
        const next: StoredSessionState = {
          ...state,
          crisisFollowUp: 'answered',
        };
        await this.save(conversationId, next);
        const isLikely = said === likely;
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
      const [yes, no] = checkInChoices(language).map((c) => c.toLowerCase());
      const saidYes =
        said === yes || /^(yes|yeah|ok|okay|haan|han|हाँ|हां)\b/i.test(said);
      const saidNo = said === no || /^(no|nahi|nahin|नहीं)\b/i.test(said);
      if (saidYes || saidNo) {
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
      // A session stopped by a crisis never resumes (S8).
      if (state.stopReason === 'crisis' || !asksToRestart(turn.text)) {
        return { ...base, mode: 'ended', state };
      }
      state = null;
    }

    const step = state ? waitingStep(script, state) : null;
    if (state && step?.kind === 'practice') {
      return { ...base, mode: 'practice', state, step };
    }
    const fromCode = state && step ? moveFromMessage(step, turn.text) : null;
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
  ): Promise<{ decision: ChatbotDecision; crisisInformation: boolean }> {
    if (!composable(decided)) {
      return { decision: decided, crisisInformation: false };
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
        const risk = planRisk(
          turn.text,
          model?.plan?.what,
          model?.plan?.when,
          model?.plan?.where,
        );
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
    const tail = this.tail(turn, script, language, state, advance, delivered);
    lines.push(...tail.lines);
    const next = tail.next;
    let choices = tail.choices;
    if (!tail.ended && !advance.waiting && step && move === 'stay') {
      choices = choicesOf(step);
    }

    await this.save(prepared.conversationId, next);
    await this.results?.record(
      turn.chatbot.id,
      script.key,
      advance.events,
      now,
    );

    const body =
      move === 'stay' ? decided.body : composeSessionBody(decided.body, lines);
    return {
      decision: {
        ...decided,
        body,
        ...(choices.length
          ? { sessionChoices: { label: script.title, options: choices } }
          : {}),
        retrievalMeta: {
          ...(decided.retrievalMeta ?? {}),
          session: {
            key: script.key,
            step: next.stepId,
            move,
            ...(isEnded(next) ? { ended: true } : {}),
          },
        },
      },
      crisisInformation: false,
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
  ): {
    lines: string[];
    next: StoredSessionState;
    choices: string[];
    ended: boolean;
  } {
    const lines = [...delivered];
    let next: StoredSessionState = withoutPractice({
      ...(before ?? {}),
      ...advance.state,
    });
    let choices: string[] = [];
    const ended = isEnded(advance.state) && !isEnded(before);
    const waiting = advance.waiting;
    if (ended) {
      lines.push(sessionFinishedLine(language));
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
    return { lines, next, choices, ended };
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
    ): ChatbotDecision => ({
      handledBy: WaHandledBy.TEMPLATE,
      body,
      ...(choices.length
        ? { sessionChoices: { label: script.title, options: choices } }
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
      );
    };
    /** The scene is over: the end-scene check and the feedback (unless paused), then the choice. */
    const endScene = async (
      lines: string[],
      scene: PracticeState,
      { feedback = true }: { feedback?: boolean } = {},
    ): Promise<ChatbotDecision> => {
      const body = [...lines];
      if (feedback) {
        body.push(practiceEndSceneLine(language, name));
        const written = await this.practice?.feedback(ask(scene.lines));
        body.push(
          written
            ? practiceFeedbackText(language, written)
            : practiceFeedbackFailed(language),
        );
      }
      const next = await saveWith({ ...scene, phase: 'feedback', lines: [] });
      const [again, carryOn] = practiceChoices(language);
      return reply(
        composeSessionBody(null, body),
        next,
        scene.attempt < MAX_PRACTICE_ATTEMPTS ? [again, carryOn] : [carryOn],
        { ended: true, feedback },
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
      const hint =
        (await this.practice?.hint(ask())) ?? practiceFallbackHint(language);
      return reply(practiceHintLine(language, hint), state, [], {
        hint: true,
      });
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
    const scene: PracticeState = {
      ...withLine(heard, { who: 'character', text: line }),
      turn: practice.turn + 1,
    };
    const shown = practiceCharacterLine(language, name, line);
    if (scene.turn >= (step.turns ?? 0)) return endScene([shown], scene);
    const next = await saveWith(scene);
    return reply(shown, next);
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
    const script = this.scriptFor(turn);
    if (!script || !turn.conversationId) return decision;
    try {
      const stored = await this.load(turn.conversationId);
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
      const asks =
        this.crisisOn() &&
        turn.chatbot.safetyPack === SafetyPackId.MENTAL_HEALTH;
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
      const language = replyLanguageOf(turn.text ?? '', turn.language);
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
  const script = scriptLanguage.toLowerCase().split('-')[0];
  if (person === 'en') return script === 'en' ? null : 'en';
  if (person === 'hi') return script === 'hi' ? null : 'hi';
  // Hinglish reads an English script well enough, and a Hindi one is rendered.
  return script === 'en' ? null : 'hi-latn';
}
