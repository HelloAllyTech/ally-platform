import {
  todayIn,
  wallTime,
  zoneOrDefault,
} from 'src/chatbot/lists/list-owner.service';

/**
 * WA-B: wall-clock helpers in an assistant's time zone (built on the lists' own `wallTime` and
 * `todayIn`, so reminders and lists agree on what "tomorrow" is).
 */

/** The day an instant falls on in the zone, as YYYY-MM-DD. */
export const dayIn = (zone: string, at: Date): string =>
  todayIn(zoneOrDefault(zone), at);

/** Minutes past midnight in the zone at an instant. */
export function minutesIn(zone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zoneOrDefault(zone),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

/** The instant of a wall time (minutes past midnight) on a day in the zone. */
export const atLocal = (zone: string, day: string, minutes: number): Date =>
  new Date(wallTime(zoneOrDefault(zone), day, minutes).at);

/** A day plus n days. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + n));
  return next.toISOString().slice(0, 10);
}

/** "HH:MM" as minutes past midnight, or null. */
export function parseHhmm(value: unknown): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value ?? ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
