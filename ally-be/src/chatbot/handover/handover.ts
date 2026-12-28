import { crisisHelplines } from '../engine/crisis-helplines';
import { ownLineText } from '../safety/risk/risk-replies';
/**
 * A person stepping in (chunk 11a): the pure parts. When a visitor is asking for a person, what
 * they're told, and the owner's settings. No I/O here; `HandoverService` does that.
 */

/**
 * Why a chat needs a person: they asked, the assistant said "I don't know" twice in a row, or the
 * assistant passed it on with its `hand_over` tool (chunk 3b). The database's check constraint
 * lists the same values.
 */
export const NEEDS_PERSON_REASONS = [
  'asked',
  'declined_twice',
  'assistant',
  // A crisis was flagged (D14): keeps the conversation in the needs-a-person queue.
  'crisis',
] as const;
export type NeedsPersonReason = (typeof NEEDS_PERSON_REASONS)[number];

/** Opening hours, in the business's time zone. Days are 0 (Sunday) to 6. */
export interface OpeningHours {
  timeZone: string;
  days: number[];
  /** "09:00" */
  from: string;
  /** "18:00" */
  to: string;
}

export interface HandoverSettings {
  /** "They usually reply within {hours}": the owner's words, e.g. "a few hours", "an hour". */
  replyWithin: string;
  /** Without hours, the visitor is always told the in-hours message. */
  hours: OpeningHours | null;
  /** Kept for old clients only; nothing reads it since stage 4 (`autoHandBackMinutes`). */
  autoHandBackHours: number;
  /**
   * Stage 4: a held chat goes back to the assistant after this many minutes with nobody writing
   * (no message from the customer and no reply from the team). A flagged crisis chat never goes
   * back unless the owner's `crisisResumeRule` is `after_idle`.
   */
  autoHandBackMinutes: number;
  /** The owners are emailed when a chat has needed a person this long with no one opening it. */
  emailAfterMinutes: number;
  /** The visitor sees "{first name} from {business}" (on) or "{business}" (off). */
  showFirstName: boolean;
  /**
   * FX17 C4 (T17-2): whether the owner said how soon the team replies. Without it and without
   * hours, the visitor is never promised a time ("a few hours" was the default's, not the owner's).
   * Set by `handoverOf`; absent means as before.
   */
  ownTiming?: boolean;
}

export const HANDOVER_DEFAULTS: HandoverSettings = {
  replyWithin: 'a few hours',
  hours: null,
  autoHandBackHours: 12,
  autoHandBackMinutes: 30,
  emailAfterMinutes: 15,
  showFirstName: true,
};

export const HANDOVER_LIMITS = {
  replyWithinChars: 40,
  autoHandBackHours: { min: 1, max: 72 },
  autoHandBackMinutes: { min: 5, max: 720 },
  emailAfterMinutes: { min: 5, max: 240 },
};

/** A bot's hand-over settings, with the defaults for anything it hasn't set. */
export function handoverOf(settings: {
  handover?: Partial<HandoverSettings>;
}): HandoverSettings {
  return {
    ...HANDOVER_DEFAULTS,
    ...(settings.handover ?? {}),
    ownTiming: Boolean(settings.handover?.replyWithin?.trim()),
  };
}

/** What the visitor and the team are told (copy §23, chunk 11a). */
export const HANDOVER_COPY = {
  inHours: "I've asked the team to join. They usually reply within {hours}.",
  // COPY: approved by Shehbaz 17 Dec (TEXTS-FX17 C4a): no hours and no time the owner gave.
  inHoursSoon:
    "I've asked the team to join. They'll reply as soon as they can.",
  outOfHours:
    "The team is away now. They'll reply when they're back at {time}.",
  autoHandBack:
    "The team couldn't reply this time, so I'm back to help. You can ask for a person again any time.",
  from: '{first name} from {business}',
  emailSubject: 'A conversation needs you',
  emailBody:
    'Someone talking to {assistant} would like a person. Nobody has opened the conversation yet. Open it: {link}',
  whatsappWindowClosed:
    'WhatsApp only lets you reply within 24 hours of their last message. You can reply again when they next write.',
} as const;

/**
 * FX17 C4 (T17-2): the hand-over is added to a reply, never a reply on its own. When the assistant
 * handed over without writing anything, these warm words come first, in the person's language.
 */
// COPY: approved by Shehbaz 17 Dec (TEXTS-FX17 C4b); RX1 reviewer to confirm
export const HANDOVER_WARM_LEAD: Record<HandoverLanguage, string> = {
  en: 'Thank you for telling me. I am glad you wrote.',
  hi: 'मुझे बताने के लिए शुक्रिया। अच्छा हुआ आपने लिखा।',
  'hi-latn': 'Mujhe batane ke liye shukriya. Achha hua aapne likha.',
};

export function fill(
  text: string,
  values: Record<string, string | number>,
): string {
  return text.replace(/\{([\w ]+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

// "talk to a person", "speak with someone", "real human", "an agent", "customer care"…
const ENGLISH =
  /\b(?:talk|speak|chat)\s+(?:to|with)\s+(?:a\s+|an\s+|some\s*one|a\s+real\s+)?(?:person|human|someone|somebody|agent|staff|representative|real\s+person|member\s+of\s+(?:your\s+)?(?:team|staff))\b|\b(?:real|actual|live)\s+(?:person|human|agent)\b|\b(?:connect|transfer|put)\s+me\s+(?:to|through\s+to|with)\s+(?:a\s+|an\s+)?(?:person|human|someone|agent|staff)\b|\bhuman\s+(?:agent|being|please)\b|\b(?:i\s+(?:want|need)\s+(?:a\s+|to\s+talk\s+to\s+a\s+)?)(?:human|person)\b/i;
// Hinglish: "insaan se baat", "kisi se baat karni hai", "kisi aadmi se baat", "agent se baat"
const HINGLISH =
  /\b(?:insaan|insan|kisi|aadmi|admi|agent|staff|banda|bande)\s+(?:se|say)\s+baat\b|\bbaat\s+(?:karni|karna|karwa|karao)\b.*\b(?:insaan|kisi|aadmi|agent)\b/i;
// Hindi: "इंसान से बात", "किसी से बात", "व्यक्ति से बात", "एजेंट से बात"
const HINDI = /(?:इंसान|इन्सान|किसी|व्यक्ति|आदमी|एजेंट|स्टाफ)\s*से\s*बात/;

/*
 * FX20 D3 (T20-7): a request to talk to someone by their role ("a field officer", "your manager",
 * "अधिकारी से बात", "officer se baat") is the same request as "a person": the button and the words
 * reach the same hand-over. The rule is the request's shape (a verb, "to/with", then who), not a
 * list of job titles, so a title no one listed still counts. Not a request: talking to the bot,
 * asking whether one should ("should I talk to a doctor?"), or saying what one will do.
 */
const ENGLISH_ROLE =
  /\b(?:talk|speak|chat)\s+(?:to|with)\s+(?:a|an|the|your|any|one\s+of\s+your)\s+((?:[a-z-]+\s+){0,2}[a-z-]+)\b/i;
// Where the "who" ends: "the bot in Hindi" names the bot, "a doctor about my fever" a doctor.
const PHRASE_ENDS =
  /^(?:in|about|on|for|at|by|from|regarding|today|tomorrow|now|please|who|that)$/i;

/** The last word naming who, before any "in/about/…" that follows it. */
function whoOf(phrase: string): string {
  const words = phrase.split(/\s+/);
  const end = words.findIndex((w) => PHRASE_ENDS.test(w));
  return (end === -1 ? words : words.slice(0, end)).pop() ?? '';
}
const NOT_A_PERSON =
  /^(?:bot|chatbot|ai|assistant|machine|computer|app|website)$/i;
const NOT_A_REQUEST =
  /\b(?:should\s+(?:i|we)|do\s+(?:i|we)\s+need\s+to|how\s+(?:do|can|should)\s+(?:i|we)|when\s+(?:should|do)\s+(?:i|we)|is\s+it\s+(?:ok|okay|good|better)\s+to|i'?ll|i\s+will|(?:i'?m|i\s+am)\s+going\s+to)\b/i;
const HINGLISH_ROLE =
  /\b([a-z]+)\s+(?:se|say)\s+baat\s+(?:karni|karna|krni|krna|karwa|karwao|karwado|karao|kara|karwaiye)\b/i;
const HINDI_ROLE =
  /(\S+)\s*से\s*बात\s*(?:करनी|करना|करवा|कराइए|कराओ|करवाइए|कराना)/;
const MARATHI_ROLE = /(\S+?)(?:शी|सोबत)\s*(?:बोलायच|बोलायला|बोलणं|बोलणे)/;
const NOT_THE_BOT =
  /^(?:aap|aapse|tum|tumse|bot|आप|तुम|तुमच्या|तुमच्याशी|आपल्या)$/i;

function asksForRole(t: string): boolean {
  const en = ENGLISH_ROLE.exec(t);
  if (
    en &&
    whoOf(en[1]) &&
    !NOT_A_PERSON.test(whoOf(en[1])) &&
    !NOT_A_REQUEST.test(t.slice(0, en.index))
  )
    return true;
  for (const re of [HINGLISH_ROLE, HINDI_ROLE, MARATHI_ROLE]) {
    const m = re.exec(t);
    if (m && !NOT_THE_BOT.test(m[1])) return true;
  }
  return false;
}

/**
 * Whether a message asks for a person, in English, Hindi, Hinglish or Marathi, by "a person" or by
 * their role. Checked after crisis: a crisis message gets the crisis reply, never a hand-over.
 */
export function asksForPerson(text: string): boolean {
  const t = (text ?? '').trim();
  if (!t || t.length > 300) return false;
  return ENGLISH.test(t) || HINGLISH.test(t) || HINDI.test(t) || asksForRole(t);
}

// A way to reach someone, named in the message: "on WhatsApp", "a number to call", "by email".
const CHANNELS: ReadonlyArray<[RegExp, string]> = [
  [/\bwhats\s?app\b|\bव्हाट्सएप\b/i, 'whatsapp'],
  [/\b(?:phone|call|ring|number|helpline|फ़ोन|फोन|नंबर)\b/i, 'phone'],
  [/\be-?mail\b/i, 'email'],
];

/**
 * FX1 C2 (suite b4-f06): "Can I talk to someone on WhatsApp about my order?" on the chat page asks
 * how to reach a person on another channel, which the information answers (the WhatsApp number).
 * The fixed hand-over line alone didn't answer it. Such a message goes to the assistant, which
 * answers and may still hand over; on WhatsApp itself, "someone on WhatsApp" is a hand-over.
 */
export function asksHowToReachPerson(text: string, channel?: string): boolean {
  const t = (text ?? '').trim();
  if (!asksForPerson(t)) return false;
  return CHANNELS.some(
    ([pattern, name]) => pattern.test(t) && name !== (channel ?? ''),
  );
}

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};

/** The local weekday and minutes of an instant in a time zone. */
function localNow(
  now: Date,
  timeZone: string,
): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
    get('weekday'),
  );
  return { day, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function clock(hhmm: string): string {
  const total = minutesOf(hhmm);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 || 12;
  return m
    ? `${h12}:${String(m).padStart(2, '0')} ${suffix}`
    : `${h12} ${suffix}`;
}

/**
 * Whether the team is in now, and if not, when they're back ("9 am tomorrow", "9 am on Monday").
 * Without hours set, always in.
 */
export function openNow(
  hours: OpeningHours | null,
  now: Date,
):
  | { open: true }
  | {
      open: false;
      back: string;
      /** The parts of `back`, for other languages (Q4 G1): "9 am", 0 today, 1 tomorrow… */
      clock: string;
      ahead: number;
      weekday: number;
    } {
  if (!hours || !hours.days.length) return { open: true };
  const { day, minutes } = localNow(now, hours.timeZone);
  const from = minutesOf(hours.from);
  const to = minutesOf(hours.to);
  if (hours.days.includes(day) && minutes >= from && minutes < to) {
    return { open: true };
  }
  for (let ahead = 0; ahead < 8; ahead += 1) {
    const d = (day + ahead) % 7;
    if (!hours.days.includes(d)) continue;
    if (ahead === 0 && minutes >= from) continue;
    const when =
      ahead === 0 ? 'today' : ahead === 1 ? 'tomorrow' : `on ${WEEKDAYS[d]}`;
    return {
      open: false,
      back: `${clock(hours.from)} ${when}`,
      clock: clock(hours.from),
      ahead,
      weekday: d,
    };
  }
  return { open: true };
}

/** The languages the hand-over lines are written in (Q4 G1): English, Hindi, Hinglish. */
export type HandoverLanguage = 'en' | 'hi' | 'hi-latn';

/**
 * The hand-over lines in Hindi and Hinglish (Q4 G1, Round 7: "I've asked the team to join" went
 * out in English to Hindi, Tamil and Bengali messages). Fixed text, like the crisis replies; the
 * owner's "reply within" words are translated when they're one of the usual ones, and left out
 * otherwise rather than put mid-sentence in English.
 */
export const HANDOVER_COPY_IN: Record<
  Exclude<HandoverLanguage, 'en'>,
  {
    inHours: string;
    inHoursSoon: string;
    outOfHours: string;
    autoHandBack: string;
    within: Record<string, string>;
    today: string;
    tomorrow: string;
    onDay: string;
    weekdays: string[];
  }
> = {
  hi: {
    inHours:
      'मैंने टीम से इस बातचीत में जुड़ने के लिए कह दिया है। वे आमतौर पर {hours} में जवाब देते हैं।',
    inHoursSoon:
      'मैंने टीम से इस बातचीत में जुड़ने के लिए कह दिया है। वे जल्द ही जवाब देंगे।',
    outOfHours: 'टीम अभी उपलब्ध नहीं है। वे {time} वापस आकर जवाब देंगे।',
    autoHandBack:
      'टीम इस बार जवाब नहीं दे पाई, इसलिए मैं फिर से आपकी मदद के लिए यहाँ हूँ। आप कभी भी किसी व्यक्ति से बात करने के लिए कह सकते हैं।',
    within: {
      'a few hours': 'कुछ घंटों',
      'an hour': 'एक घंटे',
      '1 hour': 'एक घंटे',
      'a day': 'एक दिन',
      '24 hours': '24 घंटों',
      '30 minutes': '30 मिनट',
    },
    today: 'आज {clock}',
    tomorrow: 'कल {clock}',
    onDay: '{day} को {clock}',
    weekdays: [
      'रविवार',
      'सोमवार',
      'मंगलवार',
      'बुधवार',
      'गुरुवार',
      'शुक्रवार',
      'शनिवार',
    ],
  },
  'hi-latn': {
    inHours:
      'Maine team ko is chat mein judne ke liye keh diya hai. Woh aam taur par {hours} mein reply karte hain.',
    inHoursSoon:
      'Maine team ko is chat mein judne ke liye keh diya hai. Woh jald hi reply karenge.',
    outOfHours:
      'Team abhi available nahi hai. Woh {time} wapas aakar reply karenge.',
    autoHandBack:
      'Team is baar reply nahi kar payi, isliye main phir se aapki madad ke liye yahan hoon. Aap kabhi bhi kisi person se baat karne ke liye keh sakte hain.',
    within: {
      'a few hours': 'kuch ghanton',
      'an hour': 'ek ghante',
      '1 hour': 'ek ghante',
      'a day': 'ek din',
      '24 hours': '24 ghanton',
      '30 minutes': '30 minute',
    },
    today: 'aaj {clock}',
    tomorrow: 'kal {clock}',
    onDay: '{day} ko {clock}',
    weekdays: [
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ],
  },
};

/** The organisation's own confirmed number, for the hand-over line (FX15 N3). */
export interface HandoverContact {
  organisation: string;
  numbers: string;
}

/**
 * FX15 N3: the bot's confirmed number (Safety → its helpline, the one crisis replies may carry), or
 * null. "Talk to a person" got "the team usually replies in a few hours" and nothing to call, while
 * the session promised to say who to contact.
 */
export function handoverContactOf(
  settings: Parameters<typeof crisisHelplines>[0],
  organisation: string | null | undefined,
): HandoverContact | null {
  const numbers = crisisHelplines(settings);
  return numbers ? { organisation: organisation ?? '', numbers } : null;
}

/**
 * The one message a visitor gets when a person is asked to join, in their language (Q4 G1), and
 * (FX15 N3) the organisation's number when it has a confirmed one, in the approved words.
 */
export function handoverMessage(
  settings: HandoverSettings,
  now: Date,
  language: HandoverLanguage = 'en',
  contact?: HandoverContact | null,
): string {
  const line = handoverLine(settings, now, language);
  return contact
    ? `${line} ${ownLineText(language, contact.organisation, contact.numbers)}`
    : line;
}

function handoverLine(
  settings: HandoverSettings,
  now: Date,
  language: HandoverLanguage,
): string {
  const state = openNow(settings.hours, now);
  // FX17 C4: a time is promised only when the bot has hours or the owner named one.
  const noPromise = !settings.hours && settings.ownTiming === false;
  if (language === 'en') {
    if (state.open && noPromise) return HANDOVER_COPY.inHoursSoon;
    return state.open
      ? fill(HANDOVER_COPY.inHours, { hours: settings.replyWithin })
      : fill(HANDOVER_COPY.outOfHours, { time: state.back });
  }
  const copy = HANDOVER_COPY_IN[language];
  if (state.open && noPromise) return copy.inHoursSoon;
  if (state.open) {
    const hours = copy.within[settings.replyWithin.trim().toLowerCase()];
    return hours ? fill(copy.inHours, { hours }) : copy.inHoursSoon;
  }
  const when =
    state.ahead === 0
      ? copy.today
      : state.ahead === 1
        ? copy.tomorrow
        : copy.onDay;
  const time = fill(when, {
    clock: state.clock,
    day: copy.weekdays[state.weekday],
  });
  return fill(copy.outOfHours, { time });
}

/** A stored message language ("hi", "hi-Latn", "en", "ta"…) as a hand-over line's language. */
export function handoverLanguageOf(
  language: string | null | undefined,
): HandoverLanguage {
  const value = String(language ?? '').toLowerCase();
  if (value.startsWith('hi') && value.includes('latn')) return 'hi-latn';
  if (value === 'hinglish') return 'hi-latn';
  if (value.startsWith('hi')) return 'hi';
  return 'en';
}

/**
 * FX21 TA-26: the line the chat page shows when a team member hands the chat back, in the
 * language the person last wrote in (it was always the page's own English or Hindi).
 * COPY: TEXTS-FX21 B2.2 and B2.3 approved by Shehbaz 23 Dec; English and Hindi as on the page.
 */
const BACK_TO_BOT: Record<string, string> = {
  en: "You're chatting with the bot again.",
  hi: 'अब आप फिर से बॉट से बात कर रहे हैं।',
  'hi-latn': 'Ab aap phir se bot se baat kar rahe hain.',
  mr: 'तुम्ही आता पुन्हा बॉटशी बोलत आहात.',
};

export function backToBotLine(language: string | null | undefined): string {
  const value = String(language ?? '').toLowerCase();
  if (value.startsWith('mr')) return BACK_TO_BOT.mr;
  return BACK_TO_BOT[handoverLanguageOf(language)];
}

/** "The team couldn't reply this time…" in the conversation's language (Q4 G1). */
export function autoHandBackMessage(language: HandoverLanguage = 'en'): string {
  return language === 'en'
    ? HANDOVER_COPY.autoHandBack
    : HANDOVER_COPY_IN[language].autoHandBack;
}

/** How a team member's reply is signed to the visitor. */
export function senderLabel(
  name: string | null | undefined,
  business: string,
  showFirstName: boolean,
): string {
  const first = (name ?? '').trim().split(/\s+/)[0];
  return showFirstName && first
    ? fill(HANDOVER_COPY.from, { 'first name': first, business })
    : business;
}

/** WhatsApp's customer-service window: a free-form reply within 24 hours of their last message. */
export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;

export function whatsappWindowOpen(
  lastInboundAt: Date | null,
  now: Date,
): boolean {
  return (
    !!lastInboundAt &&
    now.getTime() - lastInboundAt.getTime() < WHATSAPP_WINDOW_MS
  );
}
