import { maskPersonalData } from '../../knowledge-base/privacy/pii-scan';

/**
 * TE1 findings (#5): a visitor's words quoted to staff (the Scorecard's "Questions it couldn't
 * answer", "Answers people weren't happy with", the Overview's top questions) never carry an ID
 * number, a phone number, an email or a date of birth. "my aadhaar is 4521 8890 1234" is shown as
 * "my aadhaar is [id number]".
 *
 * The masking is the care-team pack's (`care.mask_identifiers`, `forModels`): `maskPersonalData`,
 * which masks emails, Aadhaar-like, PAN and passport numbers and 10 to 13 digit phone numbers. It
 * has no dates, so a date of birth is masked here: a full date after "DOB", "date of birth",
 * "born" or "janm", or any full date whose year is at least 10 years ago (an appointment or a camp
 * date is this year's or next).
 */

const DATE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g;
const DOB_CUE =
  /(?:\bdob\b|\bd\.o\.b\b\.?|date of birth|\bborn(?: on)?\b|\bjanm(?: tithi| tarikh| din)?\b|जन्म(?: तिथि)?)[\s:.\-–=is]*$/i;
const BIRTH_YEAR_GAP = 10;

export function maskForStaff(
  text: string | null | undefined,
  now: Date = new Date(),
): string {
  const masked = maskPersonalData(text ?? '');
  const recent = now.getFullYear() - BIRTH_YEAR_GAP;
  return masked.replace(DATE, (match, _d, _m, year: string, at: number) => {
    const before = masked.slice(Math.max(0, at - 30), at);
    const full = year.length === 4 ? Number(year) : null;
    const birthLike = full !== null && full >= 1900 && full <= recent;
    return DOB_CUE.test(before) || birthLike ? '[date of birth]' : match;
  });
}

/** `maskForStaff` on a value that may be absent, keeping null as null. */
export const maskedOrNull = (text: string | null | undefined): string | null =>
  text == null ? null : maskForStaff(text);
