import type { ReplyLanguage } from './reply-language';

/**
 * Why a person's message got no run (CR4: credits are the only limit). The crisis check has
 * already run for it, and a crisis reply would have gone out instead.
 */
export type LimitReason =
  /** The budget, or the pool kept for everyone else, is used up; or the account is suspended. */
  | 'customers'
  /** CR4: an invited person has used their share of the budget (TEXTS-CR4 C1). */
  | 'share_used'
  /** CR4: a visitor reached the per-visitor cap set per day (C2). */
  | 'visitor_day'
  /** CR4: a visitor reached the per-visitor cap set per month (C3). */
  | 'visitor_month';

/** Every reason a turn got no run. */
export type TurnBlockReason =
  /** OUT_OF_CREDITS: no payer, budget, share, pool or cap left, or a stopped usage feed. */
  | 'out_of_credits'
  /** The owner testing with no free balance. */
  | 'owner_credits';

/** CR4: the person's own reply for the ledger's refusal reason. */
export function limitReasonFor(
  creditBlockReason: string | null | undefined,
): LimitReason {
  switch (creditBlockReason) {
    case 'person_share':
      return 'share_used';
    case 'person_daily':
      return 'visitor_day';
    case 'person_monthly':
      return 'visitor_month';
    default:
      return 'customers';
  }
}

/**
 * Fixed, honest replies, in the person's language like the run-failed reply (no AI call). Never a
 * dollar amount. Approved texts: FX2 T41 (customers), TEXTS-CR4 C1–C3.
 */
const TEXT: Record<LimitReason, Record<ReplyLanguage, string>> = {
  customers: {
    en: "This assistant isn't available right now. Please contact {business}: {contact}.",
    hi: 'यह सहायक अभी उपलब्ध नहीं है। कृपया {business} से संपर्क करें: {contact}।',
    'hi-latn':
      'Yeh assistant abhi available nahi hai. Please {business} se contact karein: {contact}.',
  },
  share_used: {
    en: "You've used your share for this assistant. Please ask {business} to add more.",
    hi: 'आपने इस सहायक के लिए अपना हिस्सा पूरा इस्तेमाल कर लिया है। कृपया और जोड़ने के लिए {business} से कहें।',
    'hi-latn':
      'Aapne is assistant ke liye apna hissa poora use kar liya hai. Please aur add karne ke liye {business} se kahein.',
  },
  visitor_day: {
    en: "You've reached today's limit for this assistant. Please try again tomorrow, or contact {business}: {contact}.",
    hi: 'आप आज के लिए इस सहायक की सीमा तक पहुँच गए हैं। कृपया कल फिर कोशिश करें, या {business} से संपर्क करें: {contact}।',
    'hi-latn':
      'Aap aaj ke liye is assistant ki limit tak pahunch gaye hain. Please kal phir try karein, ya {business} se contact karein: {contact}.',
  },
  visitor_month: {
    en: "You've reached this month's limit for this assistant. Please try again next month, or contact {business}: {contact}.",
    hi: 'आप इस महीने के लिए इस सहायक की सीमा तक पहुँच गए हैं। कृपया अगले महीने फिर कोशिश करें, या {business} से संपर्क करें: {contact}।',
    'hi-latn':
      'Aap is mahine ke liye is assistant ki limit tak pahunch gaye hain. Please agle mahine phir try karein, ya {business} se contact karein: {contact}.',
  },
};

/** C2 and C3 with no contact in the sources: "…, or contact {business} directly." */
const VISITOR_NO_CONTACT: Record<
  'visitor_day' | 'visitor_month',
  Record<ReplyLanguage, string>
> = {
  visitor_day: {
    en: "You've reached today's limit for this assistant. Please try again tomorrow, or contact {business} directly.",
    hi: 'आप आज के लिए इस सहायक की सीमा तक पहुँच गए हैं। कृपया कल फिर कोशिश करें, या सीधे {business} से संपर्क करें।',
    'hi-latn':
      'Aap aaj ke liye is assistant ki limit tak pahunch gaye hain. Please kal phir try karein, ya seedhe {business} se contact karein.',
  },
  visitor_month: {
    en: "You've reached this month's limit for this assistant. Please try again next month, or contact {business} directly.",
    hi: 'आप इस महीने के लिए इस सहायक की सीमा तक पहुँच गए हैं। कृपया अगले महीने फिर कोशिश करें, या सीधे {business} से संपर्क करें।',
    'hi-latn':
      'Aap is mahine ke liye is assistant ki limit tak pahunch gaye hain. Please agle mahine phir try karein, ya seedhe {business} se contact karein.',
  },
};

/** The customer reply with no contact in the sources: no dangling colon. */
const CUSTOMERS_NO_CONTACT: Record<ReplyLanguage, string> = {
  en: "This assistant isn't available right now. Please contact {business} directly.",
  hi: 'यह सहायक अभी उपलब्ध नहीं है। कृपया सीधे {business} से संपर्क करें।',
  'hi-latn':
    'Yeh assistant abhi available nahi hai. Please seedhe {business} se contact karein.',
};

export function limitReply(
  reason: LimitReason,
  language: ReplyLanguage,
  names: {
    business?: string | null;
    contact?: string | null;
  },
): string {
  const business = names.business?.trim() || 'the business';
  const template = names.contact
    ? TEXT[reason][language]
    : reason === 'customers'
      ? CUSTOMERS_NO_CONTACT[language]
      : reason === 'share_used'
        ? TEXT.share_used[language]
        : VISITOR_NO_CONTACT[reason][language];
  return template
    .replace('{business}', business)
    .replace('{contact}', names.contact ?? '');
}
