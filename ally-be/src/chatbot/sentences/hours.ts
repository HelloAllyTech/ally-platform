/**
 * TE1: a bot's opening hours, for `when.outside_hours` and "say when you open". Optional:
 * `settings.hours` is `{ zone, days: { mon: [['09:00', '18:00']], … } }`. A bot without hours is
 * never "outside hours". Pure.
 */
export interface OpeningHours {
  zone: string;
  days: Partial<Record<Day, [string, string][]>>;
}

type Day = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
const DAYS: Day[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function hoursProblem(hours: unknown): string | null {
  if (!hours || typeof hours !== 'object') return 'Hours are missing.';
  const h = hours as OpeningHours;
  try {
    new Intl.DateTimeFormat('en', { timeZone: h.zone });
  } catch {
    return `"${String(h.zone)}" isn't a time zone.`;
  }
  for (const [day, spans] of Object.entries(h.days ?? {})) {
    if (!DAYS.includes(day as Day)) return `"${day}" isn't a day.`;
    for (const span of spans ?? []) {
      if (!TIME.test(span[0]) || !TIME.test(span[1]) || span[0] >= span[1])
        return `${day}: a time is from HH:MM to a later HH:MM.`;
    }
  }
  return null;
}

/** The weekday and HH:MM of `now` in `zone`. */
function local(now: Date, zone: string): { day: Day; time: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = get('weekday').slice(0, 3).toLowerCase() as Day;
  const hour = get('hour') === '24' ? '00' : get('hour');
  return { day, time: `${hour}:${get('minute')}` };
}

export function isOutsideHours(
  hours: OpeningHours | null | undefined,
  now: Date,
): boolean {
  if (!hours || hoursProblem(hours)) return false;
  const { day, time } = local(now, hours.zone);
  const spans = hours.days[day] ?? [];
  return !spans.some(([from, to]) => time >= from && time < to);
}
