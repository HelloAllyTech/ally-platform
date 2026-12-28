/**
 * Good Bots phase 5: the follow-ups lever as its preview reads it, and when a check-in goes out.
 * Mirrors ally-be: `chatbot/follow-ups/follow-ups.ts` (the lever's shape, the text a person gets,
 * night mode) and `whatsapp/outbound/send/send-rules.ts` `quietUntil` (a send inside quiet hours
 * waits until they end, then is checked again). Nothing here decides what is sent; the preview
 * only shows it.
 */

export const FOLLOW_UP_LANGUAGES = ["en", "hi", "hi-latn", "mr"] as const;
export type FollowUpLanguage = (typeof FOLLOW_UP_LANGUAGES)[number];

export interface QuietWindow {
  start: string;
  end: string;
}

/** Never from 10 pm to 7 am while night mode is on (`NIGHT_HOURS`). */
export const NIGHT_HOURS: QuietWindow = { start: "22:00", end: "07:00" };
/** A good bot's WhatsApp quiet hours when nobody set them (`DEFAULT_QUIET_HOURS`). */
export const DEFAULT_QUIET_HOURS: QuietWindow = { start: "21:00", end: "08:00" };
/** WhatsApp's customer-service window: inside it a check-in is sent as written. */
export const WINDOW_HOURS = 24;

export interface CheckInView {
  id: string;
  delayHours: number;
  text: Partial<Record<FollowUpLanguage, string>>;
  templateName: string | null;
}

export interface FollowUpsView {
  on: boolean;
  /** In the order they go out. */
  checkIns: CheckInView[];
  /** The follow-ups' own quiet hours; null: the good bot's other WhatsApp messages'. */
  quietHours: QuietWindow | null;
  nightMode: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** The lever's value as the config snapshot sends it (`followUpsLever`), read defensively. */
export const followUpsView = (value: unknown): FollowUpsView => {
  const v = isRecord(value) ? value : {};
  const checkIns = (Array.isArray(v.checkIns) ? v.checkIns : [])
    .filter(isRecord)
    .map(
      (c, i): CheckInView => ({
        id: typeof c.id === "string" ? c.id : `check_in_${i + 1}`,
        delayHours: typeof c.delayHours === "number" ? c.delayHours : 0,
        text: isRecord(c.text)
          ? (Object.fromEntries(
              FOLLOW_UP_LANGUAGES.filter(l => typeof c.text[l] === "string" && c.text[l]).map(l => [
                l,
                String((c.text as Record<string, unknown>)[l]).trim(),
              ]),
            ) as CheckInView["text"])
          : {},
        templateName: typeof c.templateName === "string" ? c.templateName : null,
      }),
    )
    .sort((a, b) => a.delayHours - b.delayHours);
  const start = typeof v.quietStart === "string" ? v.quietStart : null;
  const end = typeof v.quietEnd === "string" ? v.quietEnd : null;
  return {
    on: v.on === true && checkIns.length > 0,
    checkIns,
    quietHours: start && end && HHMM.test(start) && HHMM.test(end) ? { start, end } : null,
    nightMode: v.nightMode !== false,
  };
};

/**
 * The text a person writing in `language` gets (`followUpText`): theirs, else English, else the
 * first one written. `language` is the one it is in, or null when none is written.
 */
export const textFor = (
  checkIn: Pick<CheckInView, "text">,
  language: FollowUpLanguage,
): { text: string; language: FollowUpLanguage | null } => {
  const order = [language, "en" as const, ...FOLLOW_UP_LANGUAGES];
  const found = order.find(l => checkIn.text[l]);
  return found
    ? { text: checkIn.text[found] ?? "", language: found }
    : { text: "", language: null };
};

/** The languages a check-in is written in, in the usual order. */
export const languagesOf = (checkIns: CheckInView[]): FollowUpLanguage[] =>
  FOLLOW_UP_LANGUAGES.filter(l => checkIns.some(c => c.text[l]));

export const toMinutes = (hhmm: string): number => {
  const m = HHMM.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};

const toHhmm = (minutes: number): string => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/**
 * Minutes from `at` (minutes since midnight) until the quiet window ends, or 0 when `at` is outside
 * it. Hours may cross midnight; equal start and end means none (`quietUntil`).
 */
export const minutesUntilOpen = (at: number, window: QuietWindow): number => {
  const start = toMinutes(window.start);
  const end = toMinutes(window.end);
  if (start === end) return 0;
  const minute = ((at % 1440) + 1440) % 1440;
  if (start < end) return minute >= start && minute < end ? end - minute : 0;
  if (minute >= start) return 1440 - minute + end;
  if (minute < end) return end - minute;
  return 0;
};

/** The quiet windows a check-in waits out, in order (`followUpQuietHours`). */
export const quietWindowsOf = (
  view: FollowUpsView,
  botQuiet: QuietWindow | null,
): QuietWindow[] => [
  view.quietHours ?? botQuiet ?? DEFAULT_QUIET_HOURS,
  ...(view.nightMode ? [NIGHT_HOURS] : []),
];

export interface SendTime {
  /** Days after the session ended: 0 the same day, 1 the next … */
  day: number;
  /** `HH:MM` in the good bot's time zone. */
  at: string;
  /** Quiet hours or night mode held it back. */
  moved: boolean;
  /** Hours from the session's end to the send: at 24 or more it is outside WhatsApp's window. */
  hoursAfter: number;
}

/**
 * When a check-in goes out for a session that ended at `endsAt`: `delayHours` later, then out of
 * each quiet window it lands in, checked again until it lands in none (as the sender does).
 */
export const whenItGoes = (
  endsAt: string,
  delayHours: number,
  windows: QuietWindow[],
): SendTime => {
  const ended = toMinutes(endsAt);
  let at = ended + delayHours * 60;
  let moved = false;
  // Each pass leaves one window; two windows can't hold it back more than a few times.
  for (let pass = 0; pass < 6; pass += 1) {
    const wait = windows.map(w => minutesUntilOpen(at, w)).find(m => m > 0) ?? 0;
    if (!wait) break;
    at += wait;
    moved = true;
  }
  return {
    day: Math.floor(at / 1440),
    at: toHhmm(at),
    moved,
    hoursAfter: (at - ended) / 60,
  };
};

/** How a check-in goes at that time: as written, as its template, or not at all. */
export const howItGoes = (
  checkIn: Pick<CheckInView, "templateName">,
  hoursAfter: number,
): "text" | "template" | "skipped" =>
  hoursAfter < WINDOW_HOURS ? "text" : checkIn.templateName ? "template" : "skipped";
