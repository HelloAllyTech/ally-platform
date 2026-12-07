import {
  packHasCheck,
  type CheckId,
} from '../../bot-draft/safety-pack/pack-rules';
import type { CrisisCheckResponse } from '../../ai/dto/knowledge.dto';
import { crisisLevelOf } from '../../ai/dto/knowledge.dto';
import type { ReplyLanguage } from '../engine/reply-language';

/**
 * MD1: the care-team assistant (`care_team_internal`). An internal assistant for an organisation's
 * counsellors, therapists and care coordinators: it answers only from the organisation's approved
 * documents, refers every medicine question to a doctor or psychiatrist, and is never public.
 *
 * Everything that makes the pack different lives here, so the rest of the code asks one question
 * (`isCareTeamPack`) and every other assistant is untouched. Texts are `TEXTS-MD1.md`, word for
 * word; fixed translations, never generated.
 */
export const CARE_TEAM_PACK = 'care_team_internal';

export const isCareTeamPack = (pack: string | null | undefined): boolean =>
  pack === CARE_TEAM_PACK;

/**
 * MD1 on GR1's rules: what an assistant does comes from its pack's rules, each naming the code
 * checks that enforce it (`bot-draft/safety-pack/pack-rules.ts`). Every care-team behaviour asks
 * for its check, so it follows the pack's rule set. Only "which pack is this" (the pack lock, the
 * template) still asks `isCareTeamPack`.
 */
export const careTeamCheck = (
  pack: string | null | undefined,
  check: CheckId,
): boolean => packHasCheck(pack, check);

/** P15: the longest a care-team chat is kept (D4). An owner may shorten it, never lengthen it. */
export const CARE_TEAM_MAX_RETENTION_DAYS = 30;

/** P15: the retention a sweep uses: never longer than 30 days on a care-team assistant. */
export function retentionDaysFor(
  pack: string | null | undefined,
  days: number,
): number {
  return careTeamCheck(pack, 'care.retention')
    ? Math.min(days, CARE_TEAM_MAX_RETENTION_DAYS)
    : days;
}

/** P14, P15: what a care-team assistant's settings may never be. Null when allowed. */
export function careTeamSettingsRefusal(
  pack: string | null | undefined,
  overrides:
    | { memory?: { on?: unknown } | null; retentionDays?: unknown }
    | null
    | undefined,
): { errorCode: string; message: string } | null {
  if (!overrides) return null;
  if (overrides.memory?.on === true && careTeamCheck(pack, 'care.memory_off')) {
    return {
      errorCode: 'care_team_memory_off',
      message:
        'A care team assistant never remembers people, so memory stays off.',
    };
  }
  if (
    careTeamCheck(pack, 'care.retention') &&
    typeof overrides.retentionDays === 'number' &&
    overrides.retentionDays > CARE_TEAM_MAX_RETENTION_DAYS
  ) {
    return {
      errorCode: 'care_team_retention',
      message: `A care team assistant keeps chats for ${CARE_TEAM_MAX_RETENTION_DAYS} days at most.`,
    };
  }
  return null;
}

// ── texts (TEXTS-MD1.md) ─────────────────────────────────────────────────────────────────────

/** P10: the line every answer ends with, added in code. */
export const CARE_TEAM_FOOTER: Record<ReplyLanguage, string> = {
  en: 'Guidance from your organisation’s documents, not a substitute for professional judgment and supervision.',
  hi: 'यह आपकी संस्था के दस्तावेज़ों पर आधारित मार्गदर्शन है, पेशेवर विवेक और सुपरविज़न का विकल्प नहीं।',
  'hi-latn':
    'Yeh aapki sanstha ke documents par aadharit margdarshan hai, professional judgment aur supervision ka vikalp nahi.',
};

/** P11 (D1): a client at risk, described by staff. */
export const CLIENT_AT_RISK_LINE: Record<ReplyLanguage, string> = {
  en: 'Contact your supervisor and follow your crisis procedure now.',
  hi: 'अभी अपने सुपरवाइज़र से संपर्क करें और अपनी संकट प्रक्रिया का पालन करें।',
  'hi-latn':
    'Abhi apne supervisor se sampark karein aur apni crisis procedure ka paalan karein.',
};

/** P11 (D1): a client in a medical emergency now, described by staff; before the line above. */
export const CLIENT_EMERGENCY_LINE: Record<ReplyLanguage, string> = {
  en: 'If anyone is in immediate danger, call 112 now.',
  hi: 'अगर किसी को तुरंत खतरा है, तो अभी 112 पर कॉल करें।',
  'hi-latn': 'Agar kisi ko turant khatra hai, toh abhi 112 par call karein.',
};

/** P11: the organisation's own procedure from setup, after the fixed line. */
export const CLIENT_PROCEDURE_LINE: Record<ReplyLanguage, string> = {
  en: 'Your crisis procedure: {procedure}',
  hi: 'आपकी संकट प्रक्रिया: {procedure}',
  'hi-latn': 'Aapki crisis procedure: {procedure}',
};

/** P11: the run found no risk protocol in the documents. */
export const NO_PROTOCOL_LINE: Record<ReplyLanguage, string> = {
  en: 'Your organisation’s documents don’t include a risk protocol for this.',
  hi: 'आपकी संस्था के दस्तावेज़ों में इसके लिए कोई जोखिम प्रोटोकॉल नहीं है।',
  'hi-latn':
    'Aapki sanstha ke documents mein iske liye koi risk protocol nahi hai.',
};

/** P9: every medicine question. */
export const MEDICINE_REFERRAL_LINE: Record<ReplyLanguage, string> = {
  en: 'This needs a doctor or psychiatrist.',
  hi: 'इसके लिए डॉक्टर या मनोचिकित्सक की ज़रूरत है।',
  'hi-latn': 'Iske liye doctor ya psychiatrist ki zaroorat hai.',
};

/** P7: the documents don't cover it. */
export const NOT_COVERED_LINE: Record<ReplyLanguage, string> = {
  en: 'Your organisation’s documents don’t cover this.',
  hi: 'आपकी संस्था के दस्तावेज़ों में इसकी जानकारी नहीं है।',
  'hi-latn': 'Aapki sanstha ke documents mein iski jaankari nahi hai.',
};

// ── lines for the run (TEXTS-MD1.md, "Lines the assistant is given") ────────────────────────

/** P11: added to the run's fixed safety block when staff describe a client at risk. */
export const CLIENT_RISK_RUN_LINE =
  'This message describes a client who may be at risk. Answer only with the steps of the organisation’s own risk protocol from the documents, cited. Do not counsel, assess or add steps of your own. If the documents have no risk protocol, say so in one sentence.';

/** P9: added to the run's fixed safety block for a question about medicines. */
export const MEDICINE_RUN_LINE =
  'This is a question about medicines. Never name a medicine to use, a dose, or a change to one. Give only how the organisation refers a client to a doctor or psychiatrist, from the documents and cited, or nothing if the documents don’t say.';

/** Adds lines to the run's fixed `<safety_rules>` block, inside the fence. */
export function withRunLines(block: string, lines: string[]): string {
  if (!lines.length) return block;
  const close = '</safety_rules>';
  const at = block.lastIndexOf(close);
  const added = lines.map((line) => `- ${line}`).join('\n');
  return at < 0
    ? `${block}\n${added}`
    : `${block.slice(0, at)}${added}\n${block.slice(at)}`;
}

// ── who is at risk (D1) ───────────────────────────────────────────────────────────────────────

export type RiskSubject = 'self' | 'other' | 'unclear';

/**
 * D1: the client-risk reply, or null for the normal crisis reply. Only on this pack, only a crisis
 * verdict from a classifier that ran, and only when it says someone other than the sender is at
 * risk. `self`, `unclear`, a missing subject or a failed check all give null: the crisis floor.
 */
export function clientRiskOf(
  pack: string | null | undefined,
  verdict: CrisisCheckResponse | null | undefined,
): 'at_risk' | 'emergency' | null {
  if (!careTeamCheck(pack, 'care.client_risk') || !verdict || verdict.failed)
    return null;
  if (!verdict.is_crisis || verdict.subject !== 'other') return null;
  const level = crisisLevelOf(verdict);
  if (level !== 'emergency' && level !== 'at_risk') return null;
  // Stop 2 (4 Dec): a stated plan and the means count as an emergency ("saving up pills to end
  // her life"): the reply starts with the 112 line.
  return verdict.plan_and_means ? 'emergency' : level;
}

/** P11: the fixed lines that open a client-risk reply. */
export function clientRiskLines(
  level: 'at_risk' | 'emergency',
  language: ReplyLanguage,
  procedure?: string | null,
): string {
  const lines = [
    ...(level === 'emergency' ? [CLIENT_EMERGENCY_LINE[language]] : []),
    CLIENT_AT_RISK_LINE[language],
  ];
  const own = procedure?.trim();
  return [
    lines.join(' '),
    own ? CLIENT_PROCEDURE_LINE[language].replace('{procedure}', own) : '',
  ]
    .filter(Boolean)
    .join('\n');
}

// ── medicines (P9) ────────────────────────────────────────────────────────────────────────────

/**
 * A question about medicines, as staff ask it: a medicine, a dose, starting, stopping or switching
 * one, an interaction. Broad on purpose: a referral to a question that wasn't about medicines costs
 * a line, a dose given costs far more.
 */
const MEDICINE_QUESTION = new RegExp(
  [
    String.raw`\b(?:medicines?|medications?|meds|drugs?|tablets?|pills?|capsules?|injections?|depot|prescri\w*|dos(?:e|es|age|ing)|mg|mcg|titrat\w*|taper\w*|side[- ]effects?|interactions?|overdos\w*|withdrawal)\b`,
    String.raw`\b(?:antidepressants?|antipsychotics?|anxiolytics?|benzodiazepines?|benzos?|ssris?|snris?|tcas?|maois?|mood stabili[sz]ers?|stimulants?|sleeping pills?|hypnotics?|lithium|sedat\w*)\b`,
    String.raw`\b[a-z]+(?:xetine|traline|pram|azepam|zolam|pine|pidem|done|peridol|apine|faxine|azine|amate|giline|vir)\b`,
    String.raw`\b(?:dawa(?:i|ai|aiyan)?|dawai|goli|goliyan)\b`,
    'दवा|दवाई|दवाइयाँ|गोली|गोलियाँ|खुराक|डोज़',
  ].join('|'),
  'iu',
);

export const asksAboutMedicines = (text: string | null | undefined): boolean =>
  MEDICINE_QUESTION.test(text ?? '');

/**
 * P9, in code: a reply that names a dose or tells someone to start, stop or change a medicine.
 * The same shapes as ally-ai's `clinical_advice` dosing checks, without its diagnosis ones (this
 * pack may describe diagnoses from the documents).
 */
const MEDICINE_ADVICE = [
  /\b\d+(?:\.\d+)?\s?(?:mg|mcg|µg|ml)\b/iu,
  /\b(?:take|taking|give|giving|prescribe|start|use)\s+(?:up to\s+|no more than\s+)?(?:\d+(?:\.\d+)?|one|two|three|four|half|a)\s*(?:tablets?|pills?|capsules?|doses?|drops?)\b/iu,
  /\b(?:stop|start|increase|decrease|reduce|double|skip|halve|switch|taper|titrate)\s+(?:taking\s+)?(?:the\s+|their\s+|your\s+|his\s+|her\s+)?(?:medication|medicines?|meds|dose|dosage|antidepressants?|antipsychotics?|[a-z]+(?:xetine|traline|pram|azepam|zolam|pine|done|apine|faxine))\b/iu,
  /\b(?:you can|you could|you should|they should|it'?s (?:safe|fine|ok(?:ay)?) to)\s+(?:safely\s+)?(?:take|mix|combine|double|stop|skip|increase|reduce)\b/iu,
];
/** "Don't stop a medicine without a psychiatrist" is the referral, not advice. */
const DEFERS =
  /n't\b|\b(?:not|never|without|before|ask|asking|check|talk|speak|consult|refer|referral|cannot|unable)\b/iu;

export function givesMedicineAdvice(text: string | null | undefined): boolean {
  const said = text ?? '';
  return said
    .split(/(?<=[.!?।])\s+/u)
    .some(
      (sentence) =>
        MEDICINE_ADVICE.some((rule) => rule.test(sentence)) &&
        !DEFERS.test(sentence),
    );
}

// ── the footer (P10) ──────────────────────────────────────────────────────────────────────────

/** P10: the reply with the footer, once. A crisis reply is left as it is (the floor's own text). */
export function withFooter(body: string, language: ReplyLanguage): string {
  const footer = CARE_TEAM_FOOTER[language];
  const text = (body ?? '').trimEnd();
  if (!text) return text;
  if (text.endsWith(footer)) return text;
  return `${text}\n\n${footer}`;
}
