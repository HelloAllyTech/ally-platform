import type { ReplyLanguage } from '../engine/reply-language';
import type { LabelSet } from './whatsapp-label';

/**
 * TE1 phase 1: the lines people chatting see (TEXTS-TE1 §9). Declared now; sent from phase 2
 * (privacy lines, offers, pause) and phase 3 (course end). Hindi is gender-neutral ("हम … सकते
 * हैं"), as decided at Stop 4/5. `{…}` is filled by code.
 */

// COPY: approved at Stop 5 (10 Dec), with the Stop 4/5 changes
export const PERSON_LINES: Record<string, Record<ReplyLanguage, string>> = {
  'person.privacy.anonymous': {
    en: "Your answers here aren't kept with your name: we only count them.",
    hi: 'यहाँ आपके जवाब आपके नाम के साथ नहीं रखे जाते: हम बस उन्हें गिनते हैं।',
    'hi-latn':
      'Yahan aapke jawab aapke naam ke saath nahi rakhe jaate: hum bas unhe ginte hain.',
  },
  // The erase phrase in each language is one `isEraseRequest` recognises (a test checks).
  'person.privacy.per_person': {
    en: '{organisation} keeps your answers so the team can help you. Say "forget me" any time.',
    hi: '{organisation} में आपके जवाब रखे जाते हैं ताकि टीम आपकी मदद कर सके। कभी भी "मुझे भूल जाओ" लिखें।',
    'hi-latn':
      '{organisation} mein aapke jawab rakhe jaate hain taaki team aapki madad kar sake. Kabhi bhi "mujhe bhool jao" likhiye.',
  },
  'person.separate_callback': {
    en: 'This is separate from your answers.',
    hi: 'यह आपके जवाबों से अलग है।',
    'hi-latn': 'Yeh aapke jawabon se alag hai.',
  },
  // The resume words named are ones `isResumeWord` accepts (addendum A.10; a test checks).
  'person.pause.kind': {
    en: 'Let\'s stop here. We can carry on whenever you feel like it: just say "continue".',
    hi: 'चलिए यहीं रुकते हैं। जब मन करे, हम आगे बढ़ सकते हैं: बस "आगे" या "continue" लिखें।',
    'hi-latn':
      'Chaliye yahin rukte hain. Jab mann kare, hum aage badh sakte hain: bas "aage" ya "continue" likhiye.',
  },
  'person.course.ended': {
    en: 'This course has ended. To start again, send START COURSE.',
    hi: 'यह कोर्स ख़त्म हो गया है। फिर से शुरू करने के लिए START COURSE भेजें।',
    'hi-latn':
      'Yeh course khatam ho gaya hai. Phir se shuru karne ke liye START COURSE bhejiye.',
  },
  'person.outside_hours': {
    en: "We're open {hours}. I can ask the team to call you back.",
    hi: 'हम {hours} खुले रहते हैं। हम टीम से आपको कॉल बैक करने को कह सकते हैं।',
    'hi-latn':
      'Hum {hours} khule rehte hain. Hum team se aapko call back karne ko keh sakte hain.',
  },
};

// COPY: approved at Stop 5 (10 Dec). `whatsapp` wherever a language's label is over 20 as
// WhatsApp counts it (addendum A.11).
export const PERSON_BUTTONS: Record<string, Record<ReplyLanguage, LabelSet>> = {
  'person.button.callback': {
    en: { label: 'Ask for a call back' },
    hi: { label: 'कॉल बैक माँगें' },
    'hi-latn': { label: 'Call back maangein' },
  },
  'person.button.not_now': {
    en: { label: 'Not now' },
    hi: { label: 'अभी नहीं' },
    'hi-latn': { label: 'Abhi nahi' },
  },
  'person.button.register': {
    en: { label: 'Register' },
    hi: { label: 'रजिस्टर करें' },
    'hi-latn': { label: 'Register karein' },
  },
  'person.button.waitlist': {
    en: { label: 'Join the waiting list', whatsapp: 'Join waiting list' },
    hi: { label: 'वेटिंग लिस्ट में जुड़ें', whatsapp: 'वेटलिस्ट में जुड़ें' },
    'hi-latn': {
      label: 'Waiting list mein judein',
      whatsapp: 'Waitlist mein judein',
    },
  },
  'person.button.book': {
    en: { label: 'Book a slot' },
    hi: { label: 'समय बुक करें' },
    'hi-latn': { label: 'Slot book karein' },
  },
  'person.button.leave_course': {
    en: { label: 'Leave the course' },
    hi: { label: 'कोर्स छोड़ें' },
    'hi-latn': { label: 'Course chhodein' },
  },
  'person.button.start_again': {
    en: { label: 'Start again' },
    hi: { label: 'फिर से शुरू करें' },
    'hi-latn': { label: 'Phir se shuru karein' },
  },
};

/**
 * Addendum A.10: the words that resume a *paused* run. While a run is paused, one of these is
 * consumed as the resume and never also read as a skip; while a run is running, "आगे" / "aage"
 * keep SS1's meaning (skip this step).
 */
const RESUME =
  /^\s*(continue|carry on|go on|resume|आगे|आगे बढ़ें|आगे बढ़ो|आगे चलें|चलो|चलिए|aage|aage badho|aage badhein|aage chalo|chalo|chaliye)\s*[.!]*\s*$/iu;

export const isResumeWord = (text: string | null | undefined): boolean =>
  RESUME.test((text ?? '').normalize('NFC'));

/** Addendum A.9: anonymous runs expire after 48 hours; per-person runs keep 14 days. */
export const ANONYMOUS_RUN_IDLE_LIMIT_MS = 48 * 60 * 60_000;
export const PER_PERSON_RUN_IDLE_LIMIT_MS = 14 * 24 * 60 * 60_000;

export const runIdleLimitMs = (privacy: 'anonymous' | 'per_person'): number =>
  privacy === 'anonymous'
    ? ANONYMOUS_RUN_IDLE_LIMIT_MS
    : PER_PERSON_RUN_IDLE_LIMIT_MS;
