import type { OpeningHours } from '../handover/handover';

/**
 * RX1 H4: a setup answer to "When is it open?" read into the hand-over's opening hours (one span
 * on some days, `settings.handover.hours`), only when the text says it one way. Anything that could
 * be read two ways gives null, and the answer stays a fact in the notes: never a guess.
 *
 * Read exactly: "Mon–Sat 10am–7pm", "Monday to Friday, 9:30 am to 5:30 pm", "Mon-Fri 09:00-18:00",
 * "daily 8am to 10pm", "24/7", "Somvar se Shanivar subah 10 se shaam 6 baje tak".
 * Null: "10–6" (10 am to 6 pm, or 10 pm to 6 am?), times with no days, two different time spans
 * ("Mon–Fri 9–5, Sat 10–2"), a span past midnight, and anything with no time at all.
 */

const DAY_WORDS: [RegExp, number][] = [
  [/^(?:sun(?:day)?|ravivar|raviwar|itwar|इतवार|रविवार)$/, 0],
  [/^(?:mon(?:day)?|somvar|somwar|सोमवार)$/, 1],
  [/^(?:tue|tues|tuesday|mangalvar|mangalwar|मंगलवार)$/, 2],
  [/^(?:wed|weds|wednesday|budhvar|budhwar|बुधवार)$/, 3],
  [/^(?:thu|thur|thurs|thursday|guruvar|guruwar|brihaspativar|गुरुवार)$/, 4],
  [/^(?:fri(?:day)?|shukravar|shukrawar|शुक्रवार)$/, 5],
  [/^(?:sat(?:urday)?|shanivar|shaniwar|शनिवार)$/, 6],
];
const DAY_TOKEN =
  'sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:rs?(?:day)?)?|thursday|fri(?:day)?|sat(?:urday)?|ravivar|raviwar|itwar|somvar|somwar|mangalvar|mangalwar|budhvar|budhwar|guruvar|guruwar|brihaspativar|shukravar|shukrawar|shanivar|shaniwar|इतवार|रविवार|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार';

const dayOf = (word: string): number | null => {
  for (const [re, n] of DAY_WORDS) if (re.test(word)) return n;
  return null;
};

const ALL = [0, 1, 2, 3, 4, 5, 6];
const RANGE_WORD = '(?:-|to|till|until|through|thru|se|से)';
/** A day's name standing alone, plural or not ("Sundays"). */
const DAY = `(?<![\\p{L}])(${DAY_TOKEN})s?(?![\\p{L}])`;
const DAY_RANGE = new RegExp(`${DAY}\\s*${RANGE_WORD}\\s*${DAY}`, 'giu');
const ONE_DAY = new RegExp(DAY, 'giu');
const EVERY_DAY =
  /\b(?:daily|every\s*day|everyday|all\s+days|all\s+week|7\s+days(?:\s+a\s+week)?|seven\s+days(?:\s+a\s+week)?|roz|rozana|har\s+din)\b/gi;
const WEEKDAYS = /\bweek\s*days?\b/gi;
const WEEKENDS = /\bweek\s*ends?\b/gi;
const ROUND_THE_CLOCK =
  /\b24\s*[x×*/]\s*7\b|\b24\s*hours?\b|\b24\s*hrs?\b|\bround\s+the\s+clock\b|\b24\s*ghante\b|\bdin\s+raat\b/i;
/** "Sunday closed", "closed on Sundays", "except Sunday", "Sunday off", "Sunday chutti". */
const CLOSED = new RegExp(
  `(?:\\b(?:closed|except|excluding|not\\s+on|band)\\s+(?:on\\s+)?((?:${DAY_TOKEN})s?(?:\\s*(?:,|and|&)\\s*(?:${DAY_TOKEN})s?)*)|((?:${DAY_TOKEN})s?(?:\\s*(?:,|and|&)\\s*(?:${DAY_TOKEN})s?)*)\\s*(?:[:-]\\s*)?(?:closed|off|holiday|chutti|band)\\b)`,
  'giu',
);

/** One time: "10", "10:30", "9.30", "6pm", "6 p.m.", "subah 10", "shaam 6 baje", "noon". */
const MERIDIEM = '(?:a\\.?m\\.?|p\\.?m\\.?)';
const PART_OF_DAY = '(?:subah|savere|sawere|dopahar|dopehar|shaam|sham|raat)';
const TIME = `(?:(${PART_OF_DAY})\\s+)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*(${MERIDIEM})?(?:\\s*baje)?|(noon|midnight)`;
const TIME_RANGE = new RegExp(
  `(?<![\\d:.])(?:${TIME})\\s*${RANGE_WORD}\\s*(?:${TIME})(?![\\d:])(?:\\s*(?:baje\\s*)?tak)?`,
  'giu',
);

interface Clock {
  hour: number;
  minute: number;
  /** 'am' | 'pm' when said (or implied by subah/shaam); null when not. */
  half: 'am' | 'pm' | null;
  /** Written as a 24-hour time (13–23, or a leading zero like 09:00). */
  h24: boolean;
  word?: 'noon' | 'midnight';
}

function clockOf(
  part: string | undefined,
  hour: string | undefined,
  minute: string | undefined,
  meridiem: string | undefined,
  word: string | undefined,
): Clock | null {
  if (word) {
    const w = word.toLowerCase() as 'noon' | 'midnight';
    return {
      hour: w === 'noon' ? 12 : 0,
      minute: 0,
      half: w === 'noon' ? 'pm' : 'am',
      h24: false,
      word: w,
    };
  }
  if (hour === undefined) return null;
  const h = Number(hour);
  const m = minute === undefined ? 0 : Number(minute);
  if (h > 23 || m > 59) return null;
  let half: Clock['half'] = meridiem
    ? meridiem.toLowerCase().startsWith('a')
      ? 'am'
      : 'pm'
    : null;
  const p = part?.toLowerCase();
  if (!half && p) {
    if (p === 'subah' || p === 'savere' || p === 'sawere') half = 'am';
    else if (p === 'dopahar' || p === 'dopehar')
      half = h === 12 || h <= 5 ? 'pm' : null;
    else if (p === 'shaam' || p === 'sham') half = 'pm';
    else if (p === 'raat') half = h >= 7 && h <= 11 ? 'pm' : null;
  }
  if (half && (h === 0 || h > 12)) return null;
  return {
    hour: h,
    minute: m,
    half,
    h24: !half && (h > 12 || h === 0 || /^0\d$/.test(hour)),
  };
}

/** Minutes after midnight, with this half of the day. */
const at = (c: Clock, half: 'am' | 'pm'): number =>
  ((c.hour % 12) + (half === 'pm' ? 12 : 0)) * 60 + c.minute;

/** The one reading of a span, or null when there are none or two. */
function spanOf(from: Clock, to: Clock): [number, number] | null {
  const readings = new Set<string>();
  const halves = (c: Clock): ('am' | 'pm' | null)[] =>
    c.half ? [c.half] : c.h24 ? [null] : ['am', 'pm'];
  for (const a of halves(from)) {
    for (const b of halves(to)) {
      const start = a === null ? from.hour * 60 + from.minute : at(from, a);
      let end = b === null ? to.hour * 60 + to.minute : at(to, b);
      // "to midnight" / "to 12 am": the end of the day.
      if (end === 0 && (to.word === 'midnight' || to.half === 'am'))
        end = 24 * 60;
      if (start < end) readings.add(`${start}-${end}`);
    }
  }
  // Neither time said its half of the day and neither is a 24-hour time: "10–6" or "9–11".
  if (!from.half && !to.half && !from.h24 && !to.h24) return null;
  if (readings.size !== 1) return null;
  const [start, end] = [...readings][0].split('-').map(Number);
  return [start, end];
}

const hhmm = (minutes: number): string => {
  const m = Math.min(minutes, 24 * 60 - 1);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

function daysIn(text: string): Set<number> {
  const days = new Set<number>();
  if (text.match(EVERY_DAY)) ALL.forEach((d) => days.add(d));
  if (text.match(WEEKDAYS)) [1, 2, 3, 4, 5].forEach((d) => days.add(d));
  if (text.match(WEEKENDS)) [0, 6].forEach((d) => days.add(d));
  let rest = text;
  for (const m of text.matchAll(DAY_RANGE)) {
    const a = dayOf(m[1].toLowerCase());
    const b = dayOf(m[2].toLowerCase());
    if (a === null || b === null) continue;
    for (let d = a; ; d = (d + 1) % 7) {
      days.add(d);
      if (d === b) break;
    }
    rest = rest.replace(m[0], ' ');
  }
  for (const m of rest.matchAll(ONE_DAY)) {
    const d = dayOf(m[1].toLowerCase());
    if (d !== null) days.add(d);
  }
  return days;
}

export function parseOpeningHours(
  text: string | null | undefined,
  timeZone: string,
): OpeningHours | null {
  if (!text?.trim()) return null;
  let t = ` ${text
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\b12\s*(noon|midnight)\b/g, '$1')
    .replace(/तक/g, 'tak')} `;

  // The days it is closed, taken out first so "Sunday closed" never reads as open on Sunday.
  const closed = new Set<number>();
  t = t.replace(CLOSED, (whole, a?: string, b?: string) => {
    for (const d of daysIn(`${a ?? ''} ${b ?? ''}`)) closed.add(d);
    return ' ';
  });

  let from: number;
  let to: number;
  const ranges = [...t.matchAll(TIME_RANGE)];
  if (ROUND_THE_CLOCK.test(t)) {
    if (ranges.length) return null;
    [from, to] = [0, 24 * 60];
    t = t.replace(ROUND_THE_CLOCK, ' ');
  } else {
    // One span only: two different ones ("Mon–Fri 9–5, Sat 10–2") don't fit one set of hours.
    const spans = new Set<string>();
    for (const m of ranges) {
      const a = clockOf(m[1], m[2], m[3], m[4], m[5]);
      const b = clockOf(m[6], m[7], m[8], m[9], m[10]);
      const span = a && b ? spanOf(a, b) : null;
      if (!span) return null;
      spans.add(span.join('-'));
      t = t.replace(m[0], ' ');
    }
    if (spans.size !== 1) return null;
    [from, to] = [...spans][0].split('-').map(Number);
  }

  const days = daysIn(t);
  // "24/7" says every day; anything else must name its days.
  if (!days.size && to - from === 24 * 60) ALL.forEach((d) => days.add(d));
  for (const d of closed) days.delete(d);
  if (!days.size) return null;
  // A number left over (a second time, "10 to 6 and 7") is something not read: null.
  const left = t
    .replace(EVERY_DAY, ' ')
    .replace(WEEKDAYS, ' ')
    .replace(WEEKENDS, ' ');
  if (/\d/.test(left)) return null;
  return {
    timeZone,
    days: [...days].sort((a, b) => a - b),
    from: hhmm(from),
    to: hhmm(to),
  };
}
