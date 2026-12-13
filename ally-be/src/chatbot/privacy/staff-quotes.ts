import { maskPersonalData } from '../../knowledge-base/privacy/pii-scan';
import { maskIds } from './identity-mask';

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

export function maskForStaff(
  text: string | null | undefined,
  now: Date = new Date(),
  /** Names known for this visitor (their contact name): masked as `[name]` (RX1 G1). */
  names: string[] = [],
): string {
  // RX1 G1: a phone with the country code is read as a phone first, so it never reads as an ID.
  const ids = maskIds(text, { phones: 'mask', now });
  return maskPersonalData(
    ids,
    names.filter((n) => n.trim().length >= 3),
  );
}

/** `maskForStaff` on a value that may be absent, keeping null as null. */
export const maskedOrNull = (text: string | null | undefined): string | null =>
  text == null ? null : maskForStaff(text);
