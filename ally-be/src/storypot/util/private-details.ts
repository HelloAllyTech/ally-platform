/**
 * Rule 9: hold anything that seems to contain private details about people.
 *
 * This is a careful guess from patterns, not proof. A held item is not used for any video
 * until an Owner looks at it and either removes it or says it holds no private details.
 * The reason returned never repeats the detail itself.
 */
const PATTERNS: { reason: string; test: (text: string) => boolean }[] = [
  {
    reason: 'It seems to contain an ID number, such as an Aadhaar number.',
    test: (t) => /(?<!\d)\d{4}[ -]\d{4}[ -]\d{4}(?!\d)/.test(t),
  },
  {
    reason: 'It seems to contain a tax or PAN number.',
    test: (t) => /\b[A-Z]{5}\d{4}[A-Z]\b/.test(t),
  },
  {
    reason: 'It seems to contain a bank or card number.',
    test: (t) => /(?<!\d)(?:\d[ -]?){15,18}\d(?!\d)/.test(t),
  },
  {
    reason: 'It seems to contain a date of birth.',
    test: (t) => /\b(date of birth|d\.?o\.?b\.?|born on)\b/i.test(t),
  },
  {
    reason:
      'It seems to contain notes about a person, such as a patient, client or case.',
    test: (t) =>
      /\b(patient name|client name|case notes?|session notes?|medical record|diagnos(is|ed)|prescription|caller name|student id|roll no\.?)\b/i.test(
        t,
      ),
  },
  {
    reason: 'It seems to contain phone numbers of several people.',
    test: (t) => {
      const found = t.match(
        /(?<!\d)(?:\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\d)/g,
      );
      return (
        new Set((found ?? []).map((n) => n.replace(/\D/g, '').slice(-10)))
          .size >= 3
      );
    },
  },
  {
    reason: 'It seems to contain email addresses of several people.',
    test: (t) => {
      const found = t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g);
      return new Set((found ?? []).map((e) => e.toLowerCase())).size >= 3;
    },
  },
];

/** A plain reason to hold the text, or null when nothing was noticed. */
export function privateDetailsReason(
  text: string | null | undefined,
): string | null {
  if (!text) return null;
  for (const pattern of PATTERNS) {
    if (pattern.test(text)) return pattern.reason;
  }
  return null;
}
