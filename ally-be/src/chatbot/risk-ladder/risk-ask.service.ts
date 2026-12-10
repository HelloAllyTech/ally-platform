import { Injectable } from '@nestjs/common';
import { LoggerService } from '../../logger/logger.service';
import { RedisService } from '../../redis/service/redis.service';

/** How long a question waits for its answer. After that the next message is handled as usual. */
export const RISK_ASK_TTL_S = 30 * 60;

/** Each Redis call gets this long: ioredis queues commands while it is disconnected. */
export const RISK_ASK_REDIS_MS = 500;

/** The question the bot asked (Good Bots phase 5, ask first), waiting for the person's answer. */
export interface PendingRiskAsk {
  /** The message that carried the possible sign of risk: answered warmly on a No. */
  text: string;
  /** When it was asked (ISO). */
  at: string;
}

/**
 * What is waiting: nothing, the question, or unknown (Redis failed or held something unreadable).
 * The engine reads unknown from the chat itself, and fails closed.
 */
export type PendingRiskRead =
  | { state: 'none' }
  | { state: 'pending'; ask: PendingRiskAsk }
  | { state: 'unknown' };

/**
 * Good Bots phase 5, the risk ladder's ask-first step: the question waiting for its answer, one per
 * conversation, in Redis for 30 minutes. Every call is bounded and never throws: a write that fails
 * means the question isn't asked (the person gets today's reply), and a read that fails is unknown.
 */
@Injectable()
export class RiskAskService {
  private readonly logger = LoggerService.getInstance(RiskAskService.name);

  constructor(private readonly redis: RedisService) {}

  private key(chatbotId: string, conversationId: string): string {
    return `risk-ask:${chatbotId}:${conversationId}`;
  }

  /** Store the question. True only when it was stored. */
  async remember(
    chatbotId: string,
    conversationId: string,
    ask: PendingRiskAsk,
  ): Promise<boolean> {
    try {
      await bounded(
        this.redis.set(
          this.key(chatbotId, conversationId),
          JSON.stringify(ask),
          RISK_ASK_TTL_S,
        ),
      );
      return true;
    } catch (error) {
      this.logger.warn(
        `Could not store the risk question, so it wasn't asked: ${reason(error)}`,
      );
      return false;
    }
  }

  async pending(
    chatbotId: string,
    conversationId: string,
  ): Promise<PendingRiskRead> {
    try {
      const raw = await bounded(
        this.redis.get(this.key(chatbotId, conversationId)),
      );
      if (!raw) return { state: 'none' };
      const ask = JSON.parse(raw) as Partial<PendingRiskAsk> | null;
      if (!ask || typeof ask.text !== 'string') return { state: 'unknown' };
      return {
        state: 'pending',
        ask: { text: ask.text, at: String(ask.at ?? '') },
      };
    } catch (error) {
      this.logger.warn(`Could not read the risk question: ${reason(error)}`);
      return { state: 'unknown' };
    }
  }

  /** Drop the question. A failure is logged: the engine never treats a stale one as current. */
  async forget(chatbotId: string, conversationId: string): Promise<void> {
    try {
      await bounded(this.redis.del(this.key(chatbotId, conversationId)));
    } catch (error) {
      this.logger.warn(`Could not drop the risk question: ${reason(error)}`);
    }
  }
}

const reason = (error: unknown) =>
  error instanceof Error ? error.message : 'unknown';

/** The call, or a rejection after `RISK_ASK_REDIS_MS`. */
function bounded<T>(call: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Redis did not answer in time')),
      RISK_ASK_REDIS_MS,
    );
    timer.unref?.();
  });
  return Promise.race([call, timeout]).finally(() => clearTimeout(timer));
}
