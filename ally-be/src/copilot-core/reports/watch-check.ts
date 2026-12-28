import type { WatchCondition } from './report-schedule';

/**
 * AF3-R watches (TEXTS-AF3 §5): code decides whether one fired, never a model. A watch fires when
 * its condition turns true (it was false at the last check, or never checked); a list watch fires
 * when the list has more entries than at the last check, and its first check only counts them.
 */
export interface WatchReads {
  /** People waiting for a person (the Inbox's filter) for over `minutes`. */
  waitingOver(botId: string, minutes: number): Promise<number>;
  /** Safety moments no one has taken (the crisis alert's "taken") for over `minutes`. */
  safetyUntakenFor(botId: string, minutes: number): Promise<number>;
  /** An event's booked places and seats (the list's own capacity rule). */
  eventSeats(
    botId: string,
    eventId: string,
    userId: number,
  ): Promise<{ booked: number; max: number } | null>;
  /** How many entries a list has (its own query's count). */
  listCount(
    botId: string,
    listKey: string,
    userId: number,
  ): Promise<number | null>;
}

export interface WatchState {
  /** The condition held at the last check. */
  on: boolean;
  /** list_entry: the entries counted at the last check. */
  count?: number;
  /** What the condition saw, for the message: people waiting, seats taken… */
  seen?: Record<string, number>;
}

export interface WatchResult {
  fired: boolean;
  state: WatchState;
}

export async function checkWatch(
  c: WatchCondition,
  reads: WatchReads,
  userId: number,
  last: WatchState | null,
): Promise<WatchResult> {
  const edge = (on: boolean, seen?: Record<string, number>): WatchResult => ({
    fired: on && !last?.on,
    state: { on, ...(seen ? { seen } : {}) },
  });
  switch (c.kind) {
    case 'waiting': {
      const n = await reads.waitingOver(c.bot!, c.minutes ?? 60);
      return edge(n > (c.n ?? 0), { waiting: n });
    }
    case 'safety_unseen': {
      const n = await reads.safetyUntakenFor(c.bot!, c.minutes ?? 30);
      return edge(n > 0, { untaken: n });
    }
    case 'event_full': {
      const seats = await reads.eventSeats(c.bot!, c.event!, userId);
      if (!seats) return { fired: false, state: { on: false } };
      return edge(seats.max > 0 && seats.booked >= seats.max, {
        taken: seats.booked,
        seats: seats.max,
      });
    }
    case 'list_entry': {
      const count = await reads.listCount(c.bot!, c.list!, userId);
      if (count === null) return { fired: false, state: { on: false } };
      const before = last?.count;
      return {
        fired: before !== undefined && count > before,
        state: {
          on: false,
          count,
          seen: { new: Math.max(0, count - (before ?? count)) },
        },
      };
    }
    default:
      return { fired: false, state: { on: false } };
  }
}
