import { Injectable, Optional } from '@nestjs/common';
import { RedisService } from 'src/redis/service/redis.service';
import { dollars } from './verify-tiers';

/**
 * AF2 Part C (chunk-af2 §3 AF2-V 4; Stop 1, decision 1): the daily test cap per builder. Tests are
 * Ally's money, never the builder's credits; the cap ($3 a day, across all their bots) bounds it.
 * Before a run the tier's ceiling is reserved; after it, the reservation is settled to what the run
 * cost. Over the cap a run is refused with what's left (TT-8). The day is India's (IST): "it resets
 * at midnight" means the builder's midnight.
 *
 * Kept in Redis, by day: a counter, never a record of what was tested. Ally-paid calls are logged
 * with no creator (`allyPaidKind`), so `llm_usage` can't say whose test it was.
 */
export const VERIFY_DAILY_CAP = 3;

/** Amounts are kept in micro-dollars so the counter stays an integer. */
const MICRO = 1_000_000;
const DAY_SECONDS = 2 * 24 * 60 * 60;

/** Where the day's spend is counted: Redis live, a Map in the sandbox and specs. */
export interface VerifyCapStore {
  /** Adds `micros` (may be negative) to the builder's day and returns the new total. */
  add(day: string, userId: number, micros: number): Promise<number>;
  get(day: string, userId: number): Promise<number>;
}

export class MemoryVerifyCapStore implements VerifyCapStore {
  private readonly totals = new Map<string, number>();
  add(day: string, userId: number, micros: number) {
    const key = `${day}:${userId}`;
    const next = (this.totals.get(key) ?? 0) + micros;
    this.totals.set(key, next);
    return Promise.resolve(next);
  }
  get(day: string, userId: number) {
    return Promise.resolve(this.totals.get(`${day}:${userId}`) ?? 0);
  }
}

/** The builder's day, in India's time zone, as YYYY-MM-DD. */
export function capDay(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export interface VerifyCapView {
  cap: number;
  used: number;
  left: number;
}

export type VerifyReservation =
  | { ok: true; day: string; reserved: number; left: number }
  | {
      ok: false;
      /** TT-8's values: what the tier needs, what's left today. */
      needed: number;
      left: number;
      cap: number;
      words: string;
    };

@Injectable()
export class VerifyCapService {
  private readonly store: VerifyCapStore;

  constructor(@Optional() redis?: RedisService) {
    this.store = redis ? redisStore(redis) : new MemoryVerifyCapStore();
  }

  /** For the sandbox and specs: the same rules over another store. */
  static over(store: VerifyCapStore): VerifyCapService {
    const service = new VerifyCapService();
    (service as unknown as { store: VerifyCapStore }).store = store;
    return service;
  }

  async view(userId: number, now = new Date()): Promise<VerifyCapView> {
    const used = (await this.store.get(capDay(now), userId)) / MICRO;
    return {
      cap: VERIFY_DAILY_CAP,
      used,
      left: Math.max(0, VERIFY_DAILY_CAP - used),
    };
  }

  /**
   * Reserves a run's ceiling before it starts. Refused when it would go over the day's cap: the
   * run never starts, and the card shows TT-8 with what's left.
   */
  async reserve(
    userId: number,
    ceiling: number,
    tierName: string,
    now = new Date(),
  ): Promise<VerifyReservation> {
    const day = capDay(now);
    const micros = Math.round(ceiling * MICRO);
    const total = await this.store.add(day, userId, micros);
    if (total > VERIFY_DAILY_CAP * MICRO) {
      // Not ours to keep: give it back at once.
      const back = await this.store.add(day, userId, -micros);
      const left = Math.max(0, VERIFY_DAILY_CAP - back / MICRO);
      return {
        ok: false,
        needed: ceiling,
        left,
        cap: VERIFY_DAILY_CAP,
        words: `${tierName} needs about ${dollars(ceiling)}; today's limit has ${dollars(left)} left. It resets at midnight.`,
      };
    }
    return {
      ok: true,
      day,
      reserved: ceiling,
      left: Math.max(0, VERIFY_DAILY_CAP - total / MICRO),
    };
  }

  /**
   * After the run: the reservation becomes what it cost. A run that cost more than its ceiling
   * still counts in full (the next run is refused sooner); one that failed early costs less.
   */
  async settle(
    userId: number,
    reservation: Extract<VerifyReservation, { ok: true }>,
    spent: number,
  ): Promise<VerifyCapView> {
    const delta = Math.round(
      (Math.max(0, spent) - reservation.reserved) * MICRO,
    );
    const total = await this.store.add(reservation.day, userId, delta);
    const used = total / MICRO;
    return {
      cap: VERIFY_DAILY_CAP,
      used,
      left: Math.max(0, VERIFY_DAILY_CAP - used),
    };
  }
}

function redisStore(redis: RedisService): VerifyCapStore {
  const key = (day: string) => `af2:verify-cap:${day}`;
  return {
    async add(day, userId, micros) {
      const total = await redis.hincrBy(key(day), String(userId), micros);
      await redis.expire(key(day), DAY_SECONDS);
      return total;
    },
    async get(day, userId) {
      const all = await redis.hgetAll(key(day));
      return Number(all?.[String(userId)] ?? 0);
    },
  };
}
