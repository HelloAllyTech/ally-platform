import { WaHandledBy } from '../../whatsapp/enum/whatsapp.enum';
import type { ReplyLanguage } from '../engine/reply-language';
import { WHATSAPP_WINDOW_MS } from '../handover/handover';

/**
 * Good Bots phase 5, the Follow-ups lever (`follow_ups`): a WhatsApp check-in after a session,
 * inside WhatsApp's 24-hour window, or as a Meta-approved template outside it, never in quiet hours.
 *
 * - Stored at `chatbot.settings.followUps` = `{ checkIns, quietHours?, nightMode }`, written through
 *   the config registry (a confirm card, Owner or Editor). Read from the bot's own value only;
 *   anything unreadable is off (`followUpsOf`).
 * - When a guided session ends on WhatsApp (finished, not stopped, never on a crisis reply), each
 *   check-in is queued through the one outbound engine as purpose `bot_check_in`
 *   (`FollowUpsService`), in the person's language, `delayHours` later.
 * - When it is due, the engine skips it if the person wrote since, opted out, was flagged at risk
 *   (for good unless the owner lets a flagged chat resume), or is with a person; sends the text
 *   inside the 24-hour window; sends the template outside it only to someone opted in, else skips
 *   it; and moves it past quiet hours and night mode (`followUpQuietHours`), checking again then.
 * - Try it sends nothing: its reply lists what would be scheduled (`followUpsPreview`).
 * - A save that adds or changes a check-in WhatsApp would never let through (24 hours or more after
 *   the session, with no template) is refused (`unsendableCheckInProblem`).
 *
 * Pure: no I/O.
 */

export const FOLLOW_UPS_LIMITS = {
  checkIns: { max: 3 },
  delayHours: { min: 1, max: 72 },
  textChars: 1024,
  idChars: 32,
  templateNameChars: 512,
} as const;

/**
 * The languages a check-in's text is written in: the fixed replies' own three, and Marathi
 * (FX21 TA-18). A check-in is not a safety message, so Marathi needs no safety review here.
 */
export const FOLLOW_UP_LANGUAGES = ['en', 'hi', 'hi-latn', 'mr'] as const;
export type FollowUpLanguage = (typeof FOLLOW_UP_LANGUAGES)[number];

/** The check-in's language: Marathi when the person last wrote Marathi, else the reply language. */
export function followUpLanguageOf(
  language: ReplyLanguage,
  marathi: boolean,
): FollowUpLanguage {
  return marathi ? 'mr' : language;
}

/** What a check-in follows. Only a session today. */
export const FOLLOW_UP_AFTER = ['session'] as const;
export type FollowUpAfter = (typeof FOLLOW_UP_AFTER)[number];

/** Quiet hours when neither the follow-ups nor the bot's other automatic messages set them. */
export const DEFAULT_FOLLOW_UP_QUIET_HOURS = {
  start: '21:00',
  end: '08:00',
} as const;

/**
 * Night mode (on unless turned off): no check-in between 10 pm and 7 am where the bot is, whatever
 * its quiet hours say, so narrowing or removing quiet hours never reaches someone at night.
 */
export const NIGHT_HOURS = { start: '22:00', end: '07:00' } as const;

export interface FollowUpCheckIn {
  /** Stable within the bot: lower-case letters, digits, `_` and `-`. Part of the send's key. */
  id: string;
  after: FollowUpAfter;
  /** Hours after the session ends, 1 to 72. */
  delayHours: number;
  /** What it says inside the 24-hour window, per language; at least one. */
  text: Partial<Record<FollowUpLanguage, string>>;
  /** A Meta-approved template (no variables) for outside the window; without one it is skipped there. */
  templateName?: string;
  /** The template's language code at Meta; `en` when not given. */
  templateLanguage?: string;
}

export interface FollowUps {
  checkIns: FollowUpCheckIn[];
  /** In the bot's time zone (IST when unset). Unset: the bot's other automatic messages' hours. */
  quietHours?: { start: string; end: string };
  /** On unless false (`NIGHT_HOURS`). */
  nightMode?: boolean;
}

// COPY: needs approval (all three)
export const DEFAULT_CHECK_IN_TEXT: Record<FollowUpLanguage, string> = {
  en: 'Hi, checking in after our last session. How are you doing, and how did your plan go? Reply any time. To stop these messages, reply STOP.',
  hi: 'नमस्ते, पिछले सेशन के बाद आपका हाल जानना चाहते थे। आप कैसे हैं, और आपकी योजना कैसी रही? जब चाहें जवाब दें। ये संदेश बंद करने के लिए STOP लिखें।',
  'hi-latn':
    'Namaste, pichhle session ke baad aapka haal jaanna chahte the. Aap kaise hain, aur aapka plan kaisa raha? Jab chahein reply karein. Ye messages band karne ke liye STOP likhein.',
  // COPY: TEXTS-FX21 B2.4, approved by Shehbaz 23 Dec.
  mr: 'नमस्कार, आपल्या मागच्या सत्रानंतर तुमची चौकशी करत आहोत. तुम्ही कसे आहात, आणि तुमची योजना कशी पार पडली? कधीही उत्तर द्या. हे संदेश थांबवण्यासाठी STOP असं उत्तर द्या.',
};

/** WhatsApp's customer-service window, in hours: free text only this soon after their last message. */
export const WHATSAPP_WINDOW_HOURS = WHATSAPP_WINDOW_MS / (60 * 60 * 1000);

/**
 * The check-in a builder gets when they turn follow-ups on, in the three languages. 12 hours, so it
 * always goes as text: even when the default quiet hours (11 hours, 9 pm to 8 am) move it, it lands
 * inside WhatsApp's 24-hour window. In practice most people get it the next morning. (24 hours, the
 * first default, was always outside the window, so without a template it was never sent.) The id
 * stays `next_day`: it is part of each send's key.
 */
export const DEFAULT_CHECK_IN: FollowUpCheckIn = {
  id: 'next_day',
  after: 'session',
  delayHours: 12,
  text: { ...DEFAULT_CHECK_IN_TEXT },
};

const CHECK_IN_KEYS = [
  'id',
  'after',
  'delayHours',
  'text',
  'templateName',
  'templateLanguage',
];
const FOLLOW_UPS_KEYS = ['checkIns', 'quietHours', 'nightMode'];
const ID = /^[a-z0-9_-]+$/;
// Meta's template names: lower-case letters, digits and underscores.
const TEMPLATE_NAME = /^[a-z0-9_]+$/;
const TEMPLATE_LANGUAGE = /^[a-z]{2,3}(_[A-Z]{2})?$/;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isDelay = (v: unknown): v is number =>
  typeof v === 'number' &&
  Number.isInteger(v) &&
  v >= FOLLOW_UPS_LIMITS.delayHours.min &&
  v <= FOLLOW_UPS_LIMITS.delayHours.max;

// COPY: needs approval (every message below)
function checkInProblem(value: unknown, n: number): string | null {
  const which = `Check-in ${n}`;
  if (!isRecord(value)) {
    return `${which} needs { id, after, delayHours, text }.`;
  }
  const extra = Object.keys(value).filter((k) => !CHECK_IN_KEYS.includes(k));
  if (extra.length) return `${which} has no part called ${extra[0]}.`;
  if (
    typeof value.id !== 'string' ||
    !ID.test(value.id) ||
    value.id.length > FOLLOW_UPS_LIMITS.idChars
  ) {
    return `${which} needs an id of up to ${FOLLOW_UPS_LIMITS.idChars} lower-case letters, digits, _ or -.`;
  }
  if (!(FOLLOW_UP_AFTER as readonly unknown[]).includes(value.after)) {
    return `${which} follows a session: after is "session".`;
  }
  const { min, max } = FOLLOW_UPS_LIMITS.delayHours;
  if (!isDelay(value.delayHours)) {
    return `${which} is sent a whole number of hours after the session, from ${min} to ${max}.`;
  }
  if (!isRecord(value.text)) {
    return `${which} needs its text, per language: { en, hi, hi-latn, mr }.`;
  }
  const languages = Object.keys(value.text);
  const unknown = languages.find(
    (k) => !(FOLLOW_UP_LANGUAGES as readonly string[]).includes(k),
  );
  if (unknown) {
    return `${which}'s text is in en, hi, hi-latn or mr, not ${unknown}.`;
  }
  const texts = Object.values(value.text);
  if (texts.some((t) => typeof t !== 'string' || !t.trim())) {
    return `${which}'s text can't be empty; leave a language out instead.`;
  }
  if (!texts.length) return `${which} needs its text in at least one language.`;
  if (
    (texts as string[]).some(
      (t) => t.trim().length > FOLLOW_UPS_LIMITS.textChars,
    )
  ) {
    return `${which}'s text is at most ${FOLLOW_UPS_LIMITS.textChars} characters.`;
  }
  if (
    value.templateName !== undefined &&
    (typeof value.templateName !== 'string' ||
      !TEMPLATE_NAME.test(value.templateName) ||
      value.templateName.length > FOLLOW_UPS_LIMITS.templateNameChars)
  ) {
    return `${which}'s template is a Meta template name: lower-case letters, digits and _.`;
  }
  if (value.templateLanguage !== undefined) {
    if (value.templateName === undefined) {
      return `${which} has a template language but no template.`;
    }
    if (
      typeof value.templateLanguage !== 'string' ||
      !TEMPLATE_LANGUAGE.test(value.templateLanguage)
    ) {
      return `${which}'s template language is Meta's code, such as en, hi or en_US.`;
    }
  }
  return null;
}

/** Why a value can't be stored, in plain words; null when it can. Null or absent is off. */
export function followUpsProblem(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  // COPY: needs approval (every message below)
  if (!isRecord(value)) {
    return 'Follow-ups need { checkIns, quietHours, nightMode }.';
  }
  const extra = Object.keys(value).filter((k) => !FOLLOW_UPS_KEYS.includes(k));
  if (extra.length) return `Follow-ups have no part called ${extra[0]}.`;
  const checkIns = value.checkIns;
  if (!Array.isArray(checkIns) || !checkIns.length) {
    return 'Follow-ups need at least one check-in. To turn them off, clear the setting.';
  }
  if (checkIns.length > FOLLOW_UPS_LIMITS.checkIns.max) {
    return `Follow-ups have at most ${FOLLOW_UPS_LIMITS.checkIns.max} check-ins.`;
  }
  for (const [i, checkIn] of checkIns.entries()) {
    const problem = checkInProblem(checkIn, i + 1);
    if (problem) return problem;
  }
  const ids = checkIns.map((c: FollowUpCheckIn) => c.id);
  if (new Set(ids).size !== ids.length) {
    return 'Each check-in needs its own id.';
  }
  const delays = checkIns.map((c: FollowUpCheckIn) => c.delayHours);
  if (new Set(delays).size !== delays.length) {
    return 'Two check-ins can’t go at the same time: give each its own delay.';
  }
  if (value.quietHours !== undefined) {
    const q = value.quietHours;
    if (
      !isRecord(q) ||
      Object.keys(q).some((k) => k !== 'start' && k !== 'end') ||
      typeof q.start !== 'string' ||
      typeof q.end !== 'string' ||
      !HHMM.test(q.start) ||
      !HHMM.test(q.end)
    ) {
      return 'Quiet hours need a start and an end, each as HH:MM (24-hour), e.g. 21:00 and 08:00.';
    }
  }
  if (value.nightMode !== undefined && typeof value.nightMode !== 'boolean') {
    return 'Night mode is on (true) or off (false).';
  }
  return null;
}

/**
 * Whether WhatsApp would never let this check-in through. It goes only to someone who hasn't
 * written since the session (else it is skipped), so 24 hours or more later the window is always
 * closed, and without a template there is nothing it can send.
 */
export const checkInNeverSends = (
  checkIn: Pick<FollowUpCheckIn, 'delayHours' | 'templateName'>,
): boolean =>
  checkIn.delayHours >= WHATSAPP_WINDOW_HOURS && !checkIn.templateName;

/**
 * Why a save can't keep these follow-ups: a check-in it adds or changes that would never be sent
 * (`checkInNeverSends`); null when there is none. A check-in left as it was stored passes, so a bot
 * saved before this rule can still change its other parts. Reads only values `followUpsProblem`
 * accepts; anything else is that check's to refuse.
 */
export function unsendableCheckInProblem(
  before: unknown,
  after: unknown,
): string | null {
  const next = followUpsOf({ followUps: after });
  if (!next) return null;
  const stored = followUpsOf({ followUps: before })?.checkIns ?? [];
  const asStored = (c: FollowUpCheckIn) =>
    stored.some(
      (s) =>
        s.id === c.id &&
        s.delayHours === c.delayHours &&
        (s.templateName ?? null) === (c.templateName ?? null),
    );
  const n = next.checkIns.findIndex(
    (c) => checkInNeverSends(c) && !asStored(c),
  );
  if (n < 0) return null;
  // COPY: needs approval
  return `Check-in ${n + 1} goes ${next.checkIns[n].delayHours} hours after the session. That's past WhatsApp's ${WHATSAPP_WINDOW_HOURS}-hour window, where only an approved template can be sent, so it would never go out. Add the template's name, or make it under ${WHATSAPP_WINDOW_HOURS} hours.`;
}

/** The bot's follow-ups, from its own stored settings; null when off or unreadable. */
export function followUpsOf(
  settings: { followUps?: unknown } | null | undefined,
): FollowUps | null {
  const value = settings?.followUps;
  if (value === null || value === undefined || followUpsProblem(value)) {
    return null;
  }
  return value as FollowUps;
}

/** A check-in's text in the person's language: theirs, else English, else the first written. */
export function followUpText(
  checkIn: Pick<FollowUpCheckIn, 'text'>,
  language: FollowUpLanguage,
): string {
  const text = checkIn.text;
  const picked =
    text[language] ??
    text.en ??
    FOLLOW_UP_LANGUAGES.map((l) => text[l]).find(Boolean) ??
    '';
  return picked.trim();
}

/** A reply that ends a session this way never schedules a follow-up. */
const NO_FOLLOW_UP_AFTER: ReadonlySet<string> = new Set<string>([
  WaHandledBy.CRISIS,
  WaHandledBy.HANDOVER,
  WaHandledBy.ERROR,
]);

/**
 * Whether this reply ended a guided session the way a follow-up follows: it finished (or ended on
 * its own), the person didn't stop it, and the reply was no crisis, hand-over or failure. Read from
 * `retrievalMeta.session` (`SessionService.compose`).
 */
export function endsASessionForFollowUp(decision: {
  handledBy: string;
  retrievalMeta?: unknown;
  blocked?: unknown;
  off?: unknown;
}): boolean {
  if (NO_FOLLOW_UP_AFTER.has(decision.handledBy)) return false;
  if (decision.blocked || decision.off) return false;
  const meta = decision.retrievalMeta;
  if (!isRecord(meta) || !isRecord(meta.session)) return false;
  return meta.session.ended === true && meta.session.move !== 'stop';
}

/** The send's idempotency key: one per check-in per session end (the message that ended it). */
export const followUpKey = (endedBy: string, checkInId: string): string =>
  `bot_check_in:${endedBy}:${checkInId}`;

/** The check-in a send's key names, or null for a key that isn't a follow-up's. */
export function checkInIdOfKey(key: string): string | null {
  const m = /^bot_check_in:.+:([a-z0-9_-]+)$/.exec(key);
  return m ? m[1] : null;
}

/**
 * The quiet windows a follow-up waits out, in order: its own quiet hours, else the bot's other
 * automatic messages' (`settings.outbound.quietHours`, 9 pm to 8 am when unset); then night mode's.
 */
export function followUpQuietHours(
  settings:
    | {
        followUps?: unknown;
        outbound?: { quietHours?: { start?: string; end?: string } } | null;
      }
    | null
    | undefined,
): ({ start?: string; end?: string } | undefined)[] {
  const followUps = followUpsOf(settings);
  const own = followUps?.quietHours ?? settings?.outbound?.quietHours;
  return followUps?.nightMode === false ? [own] : [own, { ...NIGHT_HOURS }];
}

/** What Try it shows for a session's end: the check-ins WhatsApp would queue. Nothing is sent. */
export interface FollowUpPreview {
  id: string;
  afterHours: number;
  text: string;
  /** Outside the 24-hour window it would go as this template, or be skipped without one. */
  templateName: string | null;
}

export function followUpsPreview(
  settings: { followUps?: unknown } | null | undefined,
  decision: Parameters<typeof endsASessionForFollowUp>[0],
  language: FollowUpLanguage,
): FollowUpPreview[] {
  const followUps = followUpsOf(settings);
  if (!followUps || !endsASessionForFollowUp(decision)) return [];
  return followUps.checkIns.map((c) => ({
    id: c.id,
    afterHours: c.delayHours,
    text: followUpText(c, language),
    templateName: c.templateName ?? null,
  }));
}

/** Whether the check-in a queued send is for is still one of the bot's (else it is dropped). */
export function followUpStillSet(
  settings: { followUps?: unknown } | null | undefined,
  key: string,
): boolean {
  const id = checkInIdOfKey(key);
  return Boolean(
    id && followUpsOf(settings)?.checkIns.some((c) => c.id === id),
  );
}

// COPY: needs approval
export const FOLLOW_UPS_COST_NOTE =
  'Outside WhatsApp’s 24-hour window a check-in goes as a template message, which Meta charges for.';

/** Whether a change adds a check-in that can go as a (paid) template: the cost note's test. */
export function addsATemplate(before: unknown, after: unknown): boolean {
  const templates = (value: unknown): string[] => {
    const checkIns = isRecord(value) ? value.checkIns : null;
    return Array.isArray(checkIns)
      ? checkIns
          .map((c: unknown) => (isRecord(c) ? c.templateName : undefined))
          .filter((name): name is string => typeof name === 'string')
      : [];
  };
  const was = new Set(templates(before));
  return templates(after).some((name) => !was.has(name));
}
