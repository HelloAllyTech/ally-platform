import { GUPSHUP_FAILED_SEND_REASONS } from './wa-g-copy';
import type { ReplyLanguage } from '../chatbot/engine/reply-language';

/**
 * Every new fixed text from chunk WA-A, in one place (approved 26 Nov in
 * `docs/agents-v2/TEXTS-WA-A.md`; Hindi and Hinglish await a native speaker's review). The person-facing lines exist in English, Hindi and Hinglish,
 * like every other fixed reply (`reply-language.ts`); other languages fall back to English.
 */

// COPY: approved 26 Nov (TEXTS-WA-A.md)
/** A voice note that couldn't be transcribed, or is over 2 minutes. */
export const VOICE_NOTE_FAILED: Record<ReplyLanguage, string> = {
  en: "Sorry, I couldn't understand that voice note. Could you type your message instead?",
  hi: 'माफ़ कीजिए, मैं यह वॉइस नोट समझ नहीं पाया। क्या आप अपना संदेश लिखकर भेज सकते हैं?',
  'hi-latn':
    'Maaf kijiye, main yeh voice note samajh nahi paaya. Kya aap apna message type karke bhej sakte hain?',
};

// COPY: approved 26 Nov (TEXTS-WA-A.md)
/** An image or document: kept for the team, not read by the assistant (yet). */
export const FILE_NOT_READ: Record<ReplyLanguage, string> = {
  en: "Thanks, I've received your file, but I can't read files yet. Could you tell me in a message what you need?",
  hi: 'धन्यवाद, आपकी फ़ाइल मिल गई है, लेकिन मैं अभी फ़ाइलें नहीं पढ़ सकता। क्या आप संदेश में बता सकते हैं कि आपको क्या चाहिए?',
  'hi-latn':
    'Dhanyavaad, aapki file mil gayi hai, lekin main abhi files nahi padh sakta. Kya aap message mein bata sakte hain ki aapko kya chahiye?',
};

// COPY: approved 26 Nov (TEXTS-WA-A.md)
/** The invite-only refusal on a customer assistant, after the crisis check. */
export const INVITE_ONLY: Record<
  ReplyLanguage,
  { withContact: string; withoutContact: string }
> = {
  en: {
    withContact:
      'This assistant is by invitation. Please contact {organisation} at {contact}.',
    withoutContact:
      'This assistant is by invitation. Please contact {organisation}.',
  },
  hi: {
    withContact:
      'यह सहायक केवल आमंत्रित लोगों के लिए है। कृपया {organisation} से {contact} पर संपर्क करें।',
    withoutContact:
      'यह सहायक केवल आमंत्रित लोगों के लिए है। कृपया {organisation} से संपर्क करें।',
  },
  'hi-latn': {
    withContact:
      'Yeh assistant sirf invite kiye gaye logon ke liye hai. Kripya {organisation} se {contact} par sampark karein.',
    withoutContact:
      'Yeh assistant sirf invite kiye gaye logon ke liye hai. Kripya {organisation} se sampark karein.',
  },
};

// COPY: approved 26 Nov (TEXTS-WA-A.md)
/**
 * Why a WhatsApp send failed, in plain words for the team in the Inbox, by Meta's error code
 * (https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes). English only:
 * the dashboard is in English.
 */
export const FAILED_SEND_REASONS: Record<number, string> = {
  131047:
    'More than 24 hours have passed since they last wrote, so WhatsApp only allows an approved template now.',
  131026:
    "WhatsApp couldn't deliver it. The number may not be on WhatsApp, or their app may need updating.",
  131051: "WhatsApp doesn't support this kind of message.",
  131052: "The file they sent couldn't be downloaded from WhatsApp.",
  131053:
    "The file couldn't be sent. It may be too large, or a type WhatsApp doesn't accept.",
  131049:
    'WhatsApp held it back to limit how many business messages one person gets. Try again later.',
  131050: 'They have chosen not to receive messages from this business.',
  131056:
    'Too many messages to this person in a short time. Try again in a few minutes.',
  130429:
    'Too many messages from this number in a short time. Try again in a few minutes.',
  131048:
    'WhatsApp is limiting messages from this number because of its quality rating.',
  131021: "A message can't be sent to the same number it comes from.",
  131031: 'Meta has locked this WhatsApp number. Contact Ally.',
  131042: "There's a payment problem on the WhatsApp account. Contact Ally.",
  368: 'Meta has restricted this number for a policy issue. Contact Ally.',
  190: 'The connection to WhatsApp needs to be renewed. Contact Ally.',
  100: 'WhatsApp rejected the format of this message.',
};

// COPY: approved 26 Nov (TEXTS-WA-A.md)
export const FAILED_SEND_FALLBACK =
  "WhatsApp couldn't send it. Try again, and contact Ally if it keeps failing.";

/**
 * The plain-words reason for a failed send: by Meta's code, else (WA-G) by Gupshup's own code,
 * else the fallback. Meta's lines always win, so no Meta number's reason changes.
 */
export function failedSendReason(code: number | null | undefined): string {
  return (
    (code != null &&
      (FAILED_SEND_REASONS[code] || GUPSHUP_FAILED_SEND_REASONS[code])) ||
    FAILED_SEND_FALLBACK
  );
}

/**
 * FX1 N8 (TF2, Mann Saathi): a photo or file with a caption is answered from the caption, after
 * this line, so the reply never reads as if it had seen the picture ("Yes — Mann Saathi is at…").
 */
// COPY: needs approval (FX1 N8)
export const NOT_SEEN_LEAD: Record<
  'photo' | 'file',
  Record<ReplyLanguage, string>
> = {
  photo: {
    en: "I can't see photos yet.",
    hi: 'मैं अभी फ़ोटो नहीं देख सकता।',
    'hi-latn': 'Main abhi photo nahi dekh sakta.',
  },
  file: {
    en: "I can't read files yet.",
    hi: 'मैं अभी फ़ाइलें नहीं पढ़ सकता।',
    'hi-latn': 'Main abhi files nahi padh sakta.',
  },
};

/** A reply's opening "Yes —", "No,", "Haan," (about a photo it couldn't see): taken off. */
const SEEN_OPENING =
  /^\s*(?:yes|yeah|yep|no|nope|correct|right|that's right|that is right|haan|haa|ji haan|nahi|हाँ|जी हाँ|नहीं)(?![\p{L}\p{M}])\s*[—–,:.!-]*\s*/iu;

/** FX1 N8: the reply to a captioned photo or file: the fixed line, then the answer to the words. */
export function withNotSeenLead(
  body: string,
  unseen: 'photo' | 'file',
  language: ReplyLanguage,
): string {
  const rest = (body ?? '').replace(SEEN_OPENING, '').trim();
  const answer = rest ? rest[0].toUpperCase() + rest.slice(1) : '';
  return [NOT_SEEN_LEAD[unseen][language], answer].filter(Boolean).join(' ');
}
