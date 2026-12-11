/**
 * TE1 (addendum A.11): a button label's length as WhatsApp counts it. Every Unicode code point
 * after NFC counts, so Devanagari's combining marks (vowel signs, virama, anusvara, nukta) count
 * too. Pure.
 */

/** Meta's limit for a reply button's title. */
export const WHATSAPP_BUTTON_MAX = 20;
/** The chat page's chips. */
export const CHIP_MAX = 40;

export const whatsAppLength = (label: string): number =>
  [...(label ?? '').normalize('NFC')].length;

export interface LabelSet {
  /** The label everywhere. */
  label: string;
  /** WhatsApp's own, when `label` is over 20. */
  whatsapp?: string;
}

/**
 * Why a label can't be saved for WhatsApp, or null. Checked at save for each language.
 */
export function whatsAppLabelProblem(set: LabelSet): string | null {
  const label = (set.label ?? '').trim();
  if (!label) return 'A button needs a label.';
  if (whatsAppLength(label) > CHIP_MAX) {
    return `"${label}" is longer than ${CHIP_MAX} characters.`;
  }
  if (whatsAppLength(label) <= WHATSAPP_BUTTON_MAX) return null;
  const short = (set.whatsapp ?? '').trim();
  if (!short) {
    return `"${label}" is ${whatsAppLength(label)} characters as WhatsApp counts them. Add a short WhatsApp label of up to ${WHATSAPP_BUTTON_MAX}.`;
  }
  if (whatsAppLength(short) > WHATSAPP_BUTTON_MAX) {
    return `The WhatsApp label "${short}" is ${whatsAppLength(short)} characters as WhatsApp counts them. Keep it to ${WHATSAPP_BUTTON_MAX}.`;
  }
  return null;
}

/** The label to send on WhatsApp. */
export const whatsAppLabel = (set: LabelSet): string =>
  whatsAppLength(set.label) <= WHATSAPP_BUTTON_MAX
    ? set.label
    : (set.whatsapp ?? set.label);
