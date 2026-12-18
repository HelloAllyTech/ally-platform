import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { WaHandledBy } from '../../whatsapp/enum/whatsapp.enum';
import { PERSON_LINES } from '../blueprint/person-lines';
import {
  handoverContactOf,
  handoverMessage,
  handoverOf,
} from '../handover/handover';
import type { ChatTurn, ChatbotDecision } from '../engine/chatbot-engine.types';
import { replyLanguageOf } from '../engine/reply-language';
import { OPT_IN_SWITCHES, optInSwitchOn } from '../safety/switches';
import { COUNTER_ENFORCED } from './counter-bar';
import { botOpeningHours, isOutsideHours } from './hours';
import { countQuestions, keepQuestions } from './question-counter';
import { SentencesService } from './sentences.service';
import { type Steering, directivesBlock, steer } from './steer';

/** What the engine carries from `before` to `after` for one turn. */
export interface TurnSteering {
  steering: Steering;
  /** The instruction block the run is given, or null. */
  block: string | null;
}

/**
 * TE1 (ENGINE-SPEC §6.1 steps 4 and 7): the owner's rules in a conversation.
 *
 * - With `ASSISTANT_SENTENCES_ENABLED` off (production), `before` returns null and the engine runs
 *   exactly as before.
 * - It runs only after the crisis keywords, the access gate and BT1's taps (`decide()`), and never
 *   before the crisis classifier: a rule that replaces the reply does so in `after`, once the
 *   crisis decision is known. A crisis, safeguarding or upset reply is never changed.
 * - An upset verdict is remembered on the conversation, so upset rules apply from the next turn
 *   (addendum A.1).
 */
@Injectable()
export class SteeringService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly sentences: SentencesService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  enabled(): boolean {
    return optInSwitchOn(this.config, OPT_IN_SWITCHES.sentences);
  }

  async before(turn: ChatTurn, now = new Date()): Promise<TurnSteering | null> {
    if (!this.enabled()) return null;
    const live = await this.sentences.list(turn.chatbot.id);
    // MESH5: a test also reads the rules waiting for Publish; a live key wins over a waiting one.
    const waiting = (turn.previewRules ?? []).filter(
      (w) => !live.some((s) => s.key === w.key),
    );
    const rules = waiting.length ? [...live, ...waiting] : live;
    if (!rules.length) return null;
    const lastBot = [...(turn.history ?? [])]
      .reverse()
      .find((m) => m.role === 'assistant' || m.role === 'bot');
    // RX1 H4: the hand-over's opening hours, which owners and setup set.
    const hours = botOpeningHours(turn.chatbot.settings as never);
    const steering = steer(rules, {
      outsideHours: isOutsideHours(hours, now),
      upset: await this.upsetEarlier(turn),
      questionsLastReply: lastBot ? countQuestions(lastBot.content) : 0,
      ctx: { now, zone: hours?.zone },
    });
    return { steering, block: directivesBlock(steering) };
  }

  /**
   * After the run, with the crisis decision known. Never touches a crisis, safeguarding, upset,
   * blocked, limited or tapped reply.
   */
  async after(
    turn: ChatTurn,
    decision: ChatbotDecision,
    steered: TurnSteering | null,
  ): Promise<ChatbotDecision> {
    if (!steered) return decision;
    if (decision.upset) await this.rememberUpset(turn);
    if (
      decision.crisis ||
      decision.handledBy === WaHandledBy.CRISIS ||
      decision.safeguarding ||
      decision.upset ||
      decision.clientRisk ||
      decision.blocked ||
      decision.limited ||
      decision.off ||
      decision.tapDone
    ) {
      return decision;
    }
    const { steering } = steered;
    const language = replyLanguageOf(turn.text ?? '', turn.language);
    let out = decision;
    if (steering.replace?.then === 'then.pause_kindly') {
      out = { ...out, body: PERSON_LINES['person.pause.kind'][language] };
    } else if (steering.replace?.then === 'then.hand_over') {
      // As the agent's own hand-over (Q4 G1): the answer first, then the hand-over line.
      const line = handoverMessage(
        handoverOf(turn.settings),
        new Date(),
        language,
        handoverContactOf(turn.settings, turn.chatbot.name),
      );
      out = {
        ...out,
        handledBy: WaHandledBy.HANDOVER,
        body: out.body?.trim() ? `${out.body.trim()}\n\n${line}` : line,
        handover: 'assistant',
        unanswered: undefined,
      };
    }
    if (
      steering.maxQuestions !== null &&
      COUNTER_ENFORCED[language] &&
      countQuestions(out.body) > steering.maxQuestions
    ) {
      // Phase 1: a reply over the limit keeps its first questions (the rewrite-once step arrives
      // with ally-ai's steering check). Only in languages where the counter meets its bar (A.8).
      out = { ...out, body: keepQuestions(out.body, steering.maxQuestions) };
    }
    await this.record(turn, steering);
    return out;
  }

  private async upsetEarlier(turn: ChatTurn): Promise<boolean> {
    if (!turn.conversationId) return false;
    const [row] = await this.dataSource
      .query(
        `SELECT metadata->>'upset_at' AS upset_at FROM chatbot_conversations
          WHERE id::text = $1 AND chatbot_id = $2`,
        [turn.conversationId, turn.chatbot.id],
      )
      .catch(() => []);
    return !!row?.upset_at;
  }

  private async rememberUpset(turn: ChatTurn): Promise<void> {
    if (!turn.conversationId) return;
    await this.dataSource
      .query(
        `UPDATE chatbot_conversations
            SET metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('upset_at', now())
          WHERE id::text = $1 AND chatbot_id = $2`,
        [turn.conversationId, turn.chatbot.id],
      )
      .catch(() => undefined);
  }

  private async record(turn: ChatTurn, steering: Steering): Promise<void> {
    if (!steering.fired.length) return;
    const occurrence = turn.providerMessageId ?? `${Date.now()}`;
    await this.dataSource
      .query(
        `INSERT INTO sentence_firings (chatbot_id, sentence_id, subject_kind, subject_id, occurrence_key, result, detail)
         SELECT s.chatbot_id, s.id, 'conversation', $3, $4 || ':' || s.key,
                CASE WHEN s.key = ANY($5::text[]) THEN 'skipped' ELSE 'fired' END,
                CASE WHEN s.key = ANY($5::text[])
                     THEN '{"reason":"tell staff and set a cell run from phase 2"}'::jsonb END
           FROM assistant_sentences s
          WHERE s.chatbot_id = $1 AND s.key = ANY($2::text[]) AND s.deleted_at IS NULL
         ON CONFLICT (sentence_id, occurrence_key) DO NOTHING`,
        [
          turn.chatbot.id,
          steering.fired,
          turn.conversationId ?? null,
          occurrence,
          [...steering.tellStaff, ...steering.setCells].map((t) => t.sentence),
        ],
      )
      .catch(() => undefined);
  }
}
