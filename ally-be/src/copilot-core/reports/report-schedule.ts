import { nextRunAt } from 'src/debrief/util/debrief-schedule.util';
import type { CopilotTextLanguage } from '../texts/copilot-texts';

/**
 * AF3-R: what a schedule or a watch is, in words and in times. Pure, so the gateway's cards, the
 * runner and the specs share it. Times are India time (the debrief scheduler's own clock), the
 * builders' zone today; a stored time is `HH:MM` IST.
 */

/** What a report posts (TEXTS-AF3 §4 `{what}`). The morning brief is off unless asked for. */
export const REPORT_WHATS = [
  'weekly_report',
  'morning_brief',
  'needs_you',
] as const;
export type ReportWhat = (typeof REPORT_WHATS)[number];

/** How often a report runs. */
export const REPORT_FREQUENCIES = ['daily', 'weekly', 'monthly'] as const;
export type ReportFrequency = (typeof REPORT_FREQUENCIES)[number];

/** How often a watch is checked (TEXTS-AF3 §5 `{every}`): 15 minutes, an hour, a day. */
export const WATCH_FREQUENCIES = ['15min', '60min', 'daily'] as const;
export type WatchFrequency = (typeof WATCH_FREQUENCIES)[number];

/** What code can watch: counts on the screens (WT-6 names them). */
export const WATCH_KINDS = [
  'event_full',
  'waiting',
  'safety_unseen',
  'list_entry',
  'credits_below',
] as const;
export type WatchKind = (typeof WATCH_KINDS)[number];

export interface WatchCondition {
  kind: WatchKind;
  /** The bot it is about (a scope bot's id). Credits are the account's. */
  bot?: string;
  /** event_full: the event's record id and its name as the list shows it. */
  event?: string;
  eventName?: string;
  /** list_entry: the list's key and label. */
  list?: string;
  listLabel?: string;
  /** waiting: more than `n` people waiting for over `minutes`; safety_unseen: `minutes`. */
  n?: number;
  minutes?: number;
  /** credits_below: the amount in the account's currency, and its symbol. */
  amount?: number;
  currency?: string;
}

export interface ScheduleWhen {
  frequency: ReportFrequency | WatchFrequency;
  /** `HH:MM` India time, for daily / weekly / monthly. */
  time: string | null;
  /** 0 = Sunday … 6 = Saturday, for weekly. */
  weekday: number | null;
  /** 1–28, for monthly. */
  monthDay: number | null;
}

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** A report's when from a model's arguments, or why not. Defaults: Monday 09:00, daily 08:00. */
export function reportWhenOf(
  args: Record<string, any>,
  what: ReportWhat,
): ScheduleWhen | { refused: string } {
  const frequency = String(
    args.frequency ?? (what === 'morning_brief' ? 'daily' : 'weekly'),
  );
  if (!(REPORT_FREQUENCIES as readonly string[]).includes(frequency))
    return { refused: 'A report runs every day, every week or every month.' };
  const time = args.time == null || args.time === '' ? null : String(args.time);
  if (time !== null && !TIME.test(time))
    return { refused: 'Say the time as HH:MM, for example 09:00.' };
  const weekday =
    args.weekday == null || args.weekday === '' ? null : Number(args.weekday);
  if (
    weekday !== null &&
    !(Number.isInteger(weekday) && weekday >= 0 && weekday <= 6)
  )
    return { refused: 'Say the day of the week.' };
  const monthDay =
    args.month_day == null || args.month_day === ''
      ? null
      : Number(args.month_day);
  if (
    monthDay !== null &&
    !(Number.isInteger(monthDay) && monthDay >= 1 && monthDay <= 28)
  )
    return { refused: 'A monthly report runs on a day from 1 to 28.' };
  return {
    frequency: frequency as ReportFrequency,
    time: padTime(time ?? (what === 'morning_brief' ? '08:00' : '09:00')),
    weekday: frequency === 'weekly' ? (weekday ?? 1) : null,
    monthDay: frequency === 'monthly' ? (monthDay ?? 1) : null,
  };
}

const padTime = (t: string) => {
  const [h, m] = t.split(':');
  return `${h.padStart(2, '0')}:${m}`;
};

/** The next time it is due, strictly after `after` (the debrief scheduler's own clock). */
export function nextDue(when: ScheduleWhen, after: Date): Date {
  return nextRunAt(
    {
      frequency: when.frequency as never,
      time: when.time,
      weekday: when.weekday,
      monthDay: when.monthDay,
    },
    after,
  );
}

// ── Words (TEXTS-AF3 §4–5 give these fillers in English only; the others: COPY: needs approval) ──

type Words = Record<CopilotTextLanguage, string>;

const WHAT: Record<ReportWhat, Words> = {
  weekly_report: {
    en: 'the weekly report',
    hi: 'साप्ताहिक रिपोर्ट',
    hinglish: 'weekly report',
    mr: 'साप्ताहिक अहवाल',
  },
  morning_brief: {
    en: 'the morning brief',
    hi: 'सुबह का सार',
    hinglish: 'morning brief',
    mr: 'सकाळचा सारांश',
  },
  needs_you: {
    en: 'the needs-you list',
    hi: 'ध्यान वाली सूची',
    hinglish: 'needs-you list',
    mr: 'लक्ष हवं अशी यादी',
  },
};

export const whatText = (what: ReportWhat, lang: CopilotTextLanguage) =>
  WHAT[what][lang] ?? WHAT[what].en;

/** The name without its article, for "Your {what}" (SC-5). */
export const whatBare = (what: ReportWhat, lang: CopilotTextLanguage) =>
  whatText(what, lang).replace(/^the /, '');

const DAYS: Record<CopilotTextLanguage, string[]> = {
  en: [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ],
  hi: [
    'रविवार',
    'सोमवार',
    'मंगलवार',
    'बुधवार',
    'गुरुवार',
    'शुक्रवार',
    'शनिवार',
  ],
  hinglish: [
    'Ravivaar',
    'Somvaar',
    'Mangalvaar',
    'Budhvaar',
    'Guruvaar',
    'Shukravaar',
    'Shanivaar',
  ],
  mr: [
    'रविवार',
    'सोमवार',
    'मंगळवार',
    'बुधवार',
    'गुरुवार',
    'शुक्रवार',
    'शनिवार',
  ],
};

/** "9 am", "6:30 pm" (en); "9:00" elsewhere. */
export function clockText(
  time: string | null,
  lang: CopilotTextLanguage,
): string {
  const [h, m] = (time ?? '09:00').split(':').map(Number);
  if (lang !== 'en') return `${h}:${String(m).padStart(2, '0')}`;
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

/** SC `{when}`: "Monday at 9 am" · "day at 8 am" · "month on the 1st", after "Every". */
export function whenText(
  when: ScheduleWhen,
  lang: CopilotTextLanguage,
): string {
  const at = clockText(when.time, lang);
  if (when.frequency === 'weekly') {
    const day = DAYS[lang][when.weekday ?? 1];
    return {
      en: `${day} at ${at}`,
      hi: `${day} ${at} बजे`,
      hinglish: `${day} ${at} baje`,
      mr: `${day} ${at} वाजता`,
    }[lang];
  }
  if (when.frequency === 'monthly') {
    const d = when.monthDay ?? 1;
    return {
      en: `month on the ${ordinal(d)} at ${at}`,
      hi: `महीने की ${d} तारीख़ को ${at} बजे`,
      hinglish: `mahine ki ${d} tareekh ko ${at} baje`,
      mr: `महिन्याच्या ${d} तारखेला ${at} वाजता`,
    }[lang];
  }
  if (when.frequency === 'daily')
    return {
      en: `day at ${at}`,
      hi: `दिन ${at} बजे`,
      hinglish: `din ${at} baje`,
      mr: `दिवशी ${at} वाजता`,
    }[lang];
  return everyText(when.frequency as WatchFrequency, lang);
}

const ordinal = (n: number) =>
  `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

/** WT `{every}`: 15 minutes · hour · day. */
export function everyText(
  f: WatchFrequency,
  lang: CopilotTextLanguage,
): string {
  const words: Record<WatchFrequency, Words> = {
    '15min': {
      en: '15 minutes',
      hi: '15 मिनट',
      hinglish: '15 minute',
      mr: '15 मिनिटांनी',
    },
    '60min': { en: 'hour', hi: 'घंटे', hinglish: 'ghante', mr: 'तासाला' },
    daily: { en: 'day', hi: 'दिन', hinglish: 'din', mr: 'दिवशी' },
  };
  return words[f][lang] ?? words[f].en;
}

/** NY-3 `{wait}`: "{n} minutes" · "{n} hours" · "since yesterday". */
export function waitText(minutes: number, lang: CopilotTextLanguage): string {
  const m = Math.max(1, Math.round(minutes));
  if (m < 60)
    return {
      en: `${m} minutes`,
      hi: `${m} मिनट`,
      hinglish: `${m} minute`,
      mr: `${m} मिनिटं`,
    }[lang];
  const h = Math.round(m / 60);
  if (h < 24)
    return {
      en: `${h} hours`,
      hi: `${h} घंटे`,
      hinglish: `${h} ghante`,
      mr: `${h} तास`,
    }[lang];
  return { en: 'since yesterday', hi: 'कल', hinglish: 'kal', mr: 'कालपासून' }[
    lang
  ];
}

/** WT `{condition}`, built by code from the watch, never by the model. */
export function conditionText(
  c: WatchCondition,
  lang: CopilotTextLanguage,
): string {
  switch (c.kind) {
    case 'event_full':
      return {
        en: `${c.eventName} is full`,
        hi: `${c.eventName} भर जाए`,
        hinglish: `${c.eventName} bhar jaaye`,
        mr: `${c.eventName} भरेल`,
      }[lang];
    case 'waiting': {
      const wait = waitText(c.minutes ?? 60, lang);
      if (!c.n)
        return {
          en: `anyone waits for a person for over ${wait}`,
          hi: `कोई ${wait} से ज़्यादा इंतज़ार करे`,
          hinglish: `koi ${wait} se zyada intezaar kare`,
          mr: `कोणी ${wait} पेक्षा जास्त वाट पाहील`,
        }[lang];
      return {
        en: `more than ${c.n} people are waiting for over ${wait}`,
        hi: `${c.n} से ज़्यादा लोग ${wait} से ज़्यादा इंतज़ार करें`,
        hinglish: `${c.n} se zyada log ${wait} se zyada intezaar karein`,
        mr: `${c.n} पेक्षा जास्त लोक ${wait} पेक्षा जास्त वाट पाहतील`,
      }[lang];
    }
    case 'safety_unseen': {
      const wait = waitText(c.minutes ?? 30, lang);
      return {
        en: `a safety moment isn't looked at in ${wait}`,
        hi: `कोई सुरक्षा वाला पल ${wait} में न देखा जाए`,
        hinglish: `koi safety wala pal ${wait} mein na dekha jaaye`,
        mr: `एखादा सुरक्षेचा क्षण ${wait} मध्ये पाहिला जाणार नाही`,
      }[lang];
    }
    case 'list_entry':
      return {
        en: `${c.listLabel} gets a new entry`,
        hi: `${c.listLabel} में नई एंट्री आए`,
        hinglish: `${c.listLabel} mein nayi entry aaye`,
        mr: `${c.listLabel} मध्ये नवी नोंद येईल`,
      }[lang];
    case 'credits_below': {
      const amount = `${c.currency ?? '₹'}${c.amount}`;
      return {
        en: `credits fall under ${amount}`,
        hi: `क्रेडिट ${amount} से कम हो जाएँ`,
        hinglish: `credits ${amount} se kam ho jaayein`,
        mr: `क्रेडिट ${amount} पेक्षा कमी होतील`,
      }[lang];
    }
  }
}

/** A date as the reports say it: "29 Dec", in India time. */
export function dayText(d: Date): string {
  return new Date(d.getTime() + 330 * 60_000).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** SC-2 `{next}`: "Mon 29 Dec, 9 am" in India time. */
export function nextText(
  d: Date,
  when: ScheduleWhen,
  lang: CopilotTextLanguage,
): string {
  const ist = new Date(d.getTime() + 330 * 60_000);
  const day = DAYS[lang][ist.getUTCDay()];
  return `${day} ${dayText(d)}, ${clockText(when.time, lang)}`;
}
