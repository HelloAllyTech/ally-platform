import { Injectable, Optional } from '@nestjs/common';
import { RedisService } from 'src/redis/service/redis.service';
import { capDay } from '../verify/verify-cap';

/**
 * AF3-L (TEXTS-AF3 §11 q2, approved at Stop 2): behaviour diffs are Ally's money, capped at $2 a
 * builder a day (India's day), apart from AF2's $3 test limit. Before a diff its ceiling is held;
 * after it, the hold becomes what the diff cost. Kept in Redis by day: a counter, nothing more.
 *
 * SV3-51 (Shehbaz, 28 Dec, approved): a real check costs $1.11–$1.38, so a $0.60 ceiling under a
 * $2 cap said "1 left" and then refused it, and an owner could publish one safety change a day.
 * The ceiling now covers a real check and the cap fits three.
 */
export const DIFF_DAILY_CAP = 4.5;
/** What one diff may cost at most; a diff is refused when this isn't left today. */
export const DIFF_CEILING = 1.5;

const MICRO = 1_000_000;
const DAY_SECONDS = 2 * 24 * 60 * 60;

export interface DiffCapStore {
  add(day: string, userId: number, micros: number): Promise<number>;
}

export class MemoryDiffCapStore implements DiffCapStore {
  private readonly totals = new Map<string, number>();
  add(day: string, userId: number, micros: number) {
    const key = `${day}:${userId}`;
    const next = (this.totals.get(key) ?? 0) + micros;
    this.totals.set(key, next);
    return Promise.resolve(next);
  }
}

export type DiffHold =
  | { ok: true; day: string; held: number; left: number }
  | { ok: false; left: number };

@Injectable()
export class DiffCapService {
  private store: DiffCapStore;

  constructor(@Optional() redis?: RedisService) {
    this.store = redis
      ? {
          async add(day, userId, micros) {
            const key = `af3:diff-cap:${day}`;
            const total = await redis.hincrBy(key, String(userId), micros);
            await redis.expire(key, DAY_SECONDS);
            return total;
          },
        }
      : new MemoryDiffCapStore();
  }

  static over(store: DiffCapStore): DiffCapService {
    const service = new DiffCapService();
    service.store = store;
    return service;
  }

  async hold(userId: number, now = new Date()): Promise<DiffHold> {
    const day = capDay(now);
    const micros = Math.round(DIFF_CEILING * MICRO);
    const total = await this.store.add(day, userId, micros);
    if (total > DIFF_DAILY_CAP * MICRO) {
      const back = await this.store.add(day, userId, -micros);
      return { ok: false, left: Math.max(0, DIFF_DAILY_CAP - back / MICRO) };
    }
    return {
      ok: true,
      day,
      held: DIFF_CEILING,
      left: Math.max(0, DIFF_DAILY_CAP - total / MICRO),
    };
  }

  /** The hold becomes what the diff cost; returns what's left today. */
  async settle(
    userId: number,
    hold: Extract<DiffHold, { ok: true }>,
    spent: number,
  ): Promise<number> {
    const total = await this.store.add(
      hold.day,
      userId,
      Math.round((Math.max(0, spent) - hold.held) * MICRO),
    );
    return Math.max(0, DIFF_DAILY_CAP - total / MICRO);
  }
}
