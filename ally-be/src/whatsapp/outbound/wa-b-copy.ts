import { ReplyLanguage } from 'src/chatbot/engine/reply-language';

/**
 * WA-B: every new fixed text the outbound work adds on the server, in one place, for approval with
 * `docs/agents-v2/TEXTS-WA-B.md`. The dashboard's labels are in the admin app's
 * `pages/AssistantHome/copy/waB.ts`.
 *
 * COPY: approved 30 Nov 2026 (TEXTS-WA-B.md). Hindi and Hinglish are drafts for the internal
 * launch, still for a native speaker to check.
 */

/**
 * More ways to say STOP and START (§2), beside the English words the inbound handler already
 * knows (stop, unsubscribe, cancel, quit / start, subscribe, resume). Matched as the whole message
 * after normalising (lower case, punctuation removed), so an ordinary sentence never triggers one.
 */
export const OPT_OUT_PHRASES: Record<Exclude<ReplyLanguage, 'en'>, string[]> & {
  en: string[];
} = {
  en: [
    'stop messages',
    'stop sending',
    'stop all',
    'unsubscribe me',
    'opt out',
  ],
  hi: [
    'बंद करो',
    'बंद करें',
    'मैसेज बंद करो',
    'मैसेज बंद करें',
    'संदेश बंद करें',
    'मत भेजो',
    'मैसेज मत भेजो',
    'संदेश मत भेजो',
  ],
  'hi-latn': [
    'band karo',
    'band karein',
    'band kro',
    'message band karo',
    'messages band karo',
    'msg band karo',
    'mat bhejo',
    'message mat bhejo',
    'msg mat bhejo',
  ],
};

/**
 * Typed words for "cancel", as the whole message. When the person has a booking coming up, or got
 * a reminder or confirmation in the last 48 hours, they cancel that booking the way its Cancel
 * button does (BT1's card asks first). Otherwise they opt out, like STOP.
 */
export const CANCEL_PHRASES: string[] = [
  'cancel',
  'radd karo',
  'radd karein',
  'रद्द करें',
  'रद्द करो',
];

export const OPT_IN_PHRASES: Record<ReplyLanguage, string[]> = {
  en: ['opt in'],
  hi: ['शुरू करें', 'शुरू करो', 'फिर से शुरू करें', 'मैसेज शुरू करो'],
  'hi-latn': [
    'start karo',
    'shuru karo',
    'shuru karein',
    'phir se shuru karo',
    'message shuru karo',
  ],
};

/** Fill `{name}` placeholders. */
export const fillCopy = (
  text: string,
  values: Record<string, string>,
): string =>
  text.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);

/**
 * §4 Booking confirmation, sent as free text inside the 24-hour window (outside it, the
 * `booking_confirmed` template goes instead). `{when}` is the date and time, and the place when
 * there is one. It never says what the booking is for (a health appointment's reason stays out).
 */
export const BOOKING_CONFIRMED_TEXT: Record<ReplyLanguage, string> = {
  en: "You're booked: {when}. Reply here if you need to change it.",
  hi: 'आपकी बुकिंग हो गई है: {when}। बदलना हो तो यहीं जवाब दें।',
  'hi-latn':
    'Aapki booking ho gayi hai: {when}. Badalna ho to yahin reply karein.',
};

/**
 * §4 Callback follow-up inside the window (outside it, the `callback_followup` template): a
 * callback request is still open after the time the person asked for.
 */
export const CALLBACK_FOLLOWUP_TEXT: Record<ReplyLanguage, string> = {
  en: "Sorry we haven't called you back yet. Reply here with a good time to call, or tell us how we can help.",
  hi: 'माफ़ कीजिए, हम अभी तक आपको कॉल नहीं कर पाए। कॉल के लिए सही समय यहीं बताएँ, या बताएँ हम कैसे मदद करें।',
  'hi-latn':
    'Maaf kijiye, hum abhi tak aapko call nahi kar paaye. Call ke liye sahi samay yahin batayein, ya batayein hum kaise madad karein.',
};

/** §4 After a reminder's Confirm is tapped (no model call). */
export const REMINDER_CONFIRMED_TEXT: Record<ReplyLanguage, string> = {
  en: 'Thank you, see you then.',
  hi: 'धन्यवाद, तब मिलते हैं।',
  'hi-latn': 'Dhanyavaad, tab milte hain.',
};

/**
 * §4 What a reminder's Change and Cancel taps stand for: kept as the person's message, then
 * handled like BT1's Move and Cancel (the card asks before anything changes).
 */
export const REMINDER_TAP_TEXT: Record<
  'change' | 'cancel',
  Record<ReplyLanguage, string>
> = {
  change: {
    en: "I'd like to change my booking for {when}.",
    hi: 'मुझे {when} की बुकिंग बदलनी है।',
    'hi-latn': 'Mujhe {when} ki booking badalni hai.',
  },
  cancel: {
    en: 'Please cancel my booking for {when}.',
    hi: 'कृपया {when} की मेरी बुकिंग रद्द करें।',
    'hi-latn': 'Kripya {when} ki meri booking cancel karein.',
  },
};

/** A template's person-name variable when Ally doesn't know their name ("Hi there"). */
export const PERSON_NAME_FALLBACK: Record<ReplyLanguage, string> = {
  en: 'there',
  hi: 'जी',
  'hi-latn': 'ji',
};

/**
 * Which reminder button is which, by its words; a template's buttons are otherwise read in order
 * as Confirm, Change, Cancel.
 */
export const REMINDER_BUTTON_WORDS: Record<
  'confirm' | 'change' | 'cancel',
  string[]
> = {
  confirm: [
    'confirm',
    'yes',
    'i will come',
    'पक्का करें',
    'हाँ',
    'haan',
    'pakka',
  ],
  change: ['change', 'reschedule', 'move', 'बदलें', 'badlein', 'badlo'],
  cancel: ['cancel', 'रद्द करें', 'cancel karein', 'radd karein'],
};
