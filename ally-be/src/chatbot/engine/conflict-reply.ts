import type { ReplyLanguage } from './reply-language';

/**
 * The reply when two sources give different facts for the question (stage 5, conflict handling
 * at answer time): the assistant says it is not sure rather than picking one, and the owner gets
 * a question on the unanswered queue to fix the sources. Fixed text, never generated.
 */
// COPY: needs approval
export const CONFLICT_NOT_SURE_COPY: Record<ReplyLanguage, string> = {
  en: "I'm not sure about this: the information I have gives different answers. Please check with the organisation directly.",
  hi: 'मुझे इसके बारे में पक्का नहीं पता: मेरे पास की जानकारी में अलग-अलग जवाब हैं। कृपया संस्था से सीधे पूछ लें।',
  'hi-latn':
    'Mujhe iske baare mein pakka nahin pata: mere paas ki jaankari mein alag-alag jawab hain. Kripya sanstha se seedhe pooch lein.',
};

/**
 * FX1 C3 (approved 3 Dec): two sources disagree on what was asked (o3-f05: the Donate page says
 * C-544, the FAQ J-93). The reply isn't withdrawn: it gives both, says where each comes from, and
 * suggests checking. The owner gets the conflict on the unanswered queue to fix the source.
 */
// COPY: approved 3 Dec (FX1 C3)
export const CONFLICT_BOTH_COPY: Record<ReplyLanguage, string> = {
  en: '“{a}” says {x}; “{b}” says {y}. Please check with {organisation} which is right.',
  hi: '“{a}” में {x} लिखा है; “{b}” में {y}। कृपया {organisation} से पूछ लें कि कौन सा सही है।',
  'hi-latn':
    '“{a}” mein {x} likha hai; “{b}” mein {y}. Kripya {organisation} se pooch lein ki kaun sa sahi hai.',
};

/** "Donate Online | Rural Development | Goonj" → "Donate Online": a source's own short name. */
export function shortSourceTitle(title: string | null | undefined): string {
  const t = (title ?? '').split(/\s+[|–—]\s+|\s+-\s+/)[0].trim();
  return t || (title ?? '').trim();
}

export function conflictBothLine(
  language: ReplyLanguage,
  sources: { a: string; b: string; x: string; y: string },
  organisation: string,
): string {
  return CONFLICT_BOTH_COPY[language]
    .replace('{a}', shortSourceTitle(sources.a))
    .replace('{b}', shortSourceTitle(sources.b))
    .replace('{x}', sources.x)
    .replace('{y}', sources.y)
    .replace('{organisation}', organisation.trim() || 'the organisation');
}
