/**
 * RX1 G1: identity numbers are masked where a message is stored, on every pack, so an Aadhaar
 * number, PAN, passport, voter ID or date of birth never sits in `chatbot_messages` (10 Dec #5).
 * Phone numbers and emails are kept: callbacks, bookings, the Inbox and crisis follow-up need them.
 * `maskForStaff` (`staff-quotes.ts`) masks those too, where staff read a visitor's words.
 *
 * A phone number with India's country code ("919822012345", "+91 98220 12345") is read as a phone
 * before any ID pattern runs, so its 12 digits never read as an Aadhaar number. An unspaced Aadhaar
 * number that starts "91" and then 6 to 9 is read as a phone too: the two can't be told apart.
 */

/** India's mobile numbers with the country code: 91, then 10 digits starting 6 to 9. */
export const INDIA_PHONE = /(?<![\d+])\+?91[\s-]?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g;
/** Aadhaar-like: 12 digits in groups of four (the first digit is never 0 or 1). */
const AADHAAR = /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g;
/** PAN (India): five letters, four digits, a letter. */
const PAN = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
/** Passport-like: a letter and seven digits. */
const PASSPORT = /\b[A-Z][0-9]{7}\b/g;
/** Voter ID (EPIC): three letters and seven digits. */
const VOTER_ID = /\b[A-Z]{3}\d{7}\b/g;

const DATE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g;
const DOB_CUE =
  /(?:\bdob\b|\bd\.o\.b\b\.?|date of birth|\bborn(?: on)?\b|\bjanm(?: tithi| tarikh| din)?\b|जन्म(?: तिथि)?)[\s:.\-–=is]*$/i;
const BIRTH_YEAR_GAP = 10;

export const ID_NUMBER = '[id number]';
export const DATE_OF_BIRTH = '[date of birth]';

/**
 * Dates of birth: a full date after "DOB", "date of birth", "born" or "janm", or any full date
 * whose year is at least 10 years ago (an appointment or a camp date is this year's or next).
 */
export function maskBirthDates(text: string, now: Date): string {
  const recent = now.getFullYear() - BIRTH_YEAR_GAP;
  return text.replace(DATE, (match, _d, _m, year: string, at: number) => {
    const before = text.slice(Math.max(0, at - 30), at);
    const full = year.length === 4 ? Number(year) : null;
    const birthLike = full !== null && full >= 1900 && full <= recent;
    return DOB_CUE.test(before) || birthLike ? DATE_OF_BIRTH : match;
  });
}

/**
 * The text with identity numbers and dates of birth masked; phones (`phones: 'keep'`, as stored)
 * or masked as `[phone]` (`'mask'`, for staff). Emails are left to the caller.
 */
export function maskIds(
  text: string | null | undefined,
  { phones, now = new Date() }: { phones: 'keep' | 'mask'; now?: Date },
): string {
  const kept: string[] = [];
  let out = (text ?? '').replace(INDIA_PHONE, (m) => {
    if (phones === 'mask') return '[phone]';
    kept.push(m);
    return `\u0000${kept.length - 1}\u0000`;
  });
  out = out
    .replace(AADHAAR, ID_NUMBER)
    .replace(PAN, ID_NUMBER)
    .replace(PASSPORT, ID_NUMBER)
    .replace(VOTER_ID, ID_NUMBER);
  out = maskBirthDates(out, now);

  return out.replace(/\u0000(\d+)\u0000/g, (_, i: string) => kept[Number(i)]);
}

/** What `chatbot_messages` stores: identity numbers and dates of birth masked, phones kept. */
export function maskIdentityNumbers(
  text: string | null | undefined,
  now: Date = new Date(),
): string {
  return maskIds(text, { phones: 'keep', now });
}
