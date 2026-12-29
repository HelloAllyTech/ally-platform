import { crisisHelplines } from './crisis-helplines';
import { helplineLines, phoneIn } from './phone-text';

/**
 * RX1 H3 (decision 1, approved 11 Dec): "the number a person here can be reached on" is one field
 * to the owner. Safety's "How people reach a person" phone and the helpline number crisis replies
 * give were two stores, so a phone saved on Safety never reached a crisis reply, and setup's
 * number never showed under Safety. Now:
 * - a phone the owner types (Safety's contact, setup's phone question, the interview) is the
 *   owner's, and counts as confirmed (`helplineSource: 'owner'`);
 * - a number read from a page or a document stays a template's, unconfirmed, as Q4 G7 decided;
 * - one save writes both `humanContact.phone` and `helplineNumbers`.
 * Pure. The crisis reply texts are unchanged: this only decides which stored number they read.
 */

type Stored = {
  humanContact?: { phone?: string; email?: string; url?: string } | null;
  helplineNumbers?: string;
  helplineSource?: 'owner' | 'template' | 'setup' | null;
  helplineConfirmedAt?: string | null;
};

const digits = (text: string | null | undefined) =>
  (text ?? '').replace(/\D/g, '');
const SPLIT = /\s*(?:,(?!\d)|;|\n|\s\/\s)\s*/;

/** The helpline numbers with `phone` in them: in place of `replaces`, else first. */
export function withPhoneFirst(
  numbers: string | null | undefined,
  phone: string,
  replaces?: string | null,
): string {
  const pieces = helplineLines(numbers).split(SPLIT).filter(Boolean);
  const want = digits(phone);
  if (pieces.some((p) => digits(p).includes(want))) return pieces.join(', ');
  const old = digits(replaces);
  const at = old ? pieces.findIndex((p) => digits(p).includes(old)) : -1;
  if (at >= 0) pieces[at] = phone;
  else pieces.unshift(phone);
  return helplineLines(pieces.join(', '));
}

/**
 * What a save of the contact phone does to the helpline: null when the phone didn't change (or
 * isn't a phone number). Otherwise the helpline carries the new phone, replacing the old one, and
 * is the owner's, confirmed now.
 */
export function contactPhoneHelpline(
  previous: Stored | null | undefined,
  next: Stored,
  now: Date,
): Pick<
  Stored,
  'helplineNumbers' | 'helplineSource' | 'helplineConfirmedAt'
> | null {
  const typed = next.humanContact?.phone?.trim() ?? '';
  const before = previous?.humanContact?.phone?.trim() ?? '';
  if (!typed || !phoneIn(typed)) return null;
  if (digits(typed) === digits(before)) return null;
  // Numbers nobody confirmed (a template's, read from a page) are not carried along: the owner's
  // phone replaces them, so their save never confirms a number they didn't type.
  const kept = crisisHelplines({
    ...previous,
    helplineNumbers:
      next.helplineNumbers ?? previous?.helplineNumbers ?? undefined,
  });
  const numbers = withPhoneFirst(kept, typed, before);
  return {
    helplineNumbers: numbers,
    helplineSource: 'owner',
    helplineConfirmedAt: now.toISOString(),
  };
}

/**
 * SV3-2 (E-22b): a bot whose contact phone was saved before the Copilot's save synced it (so it
 * never stored a helpline at all) reads that phone as its owner-confirmed helpline. A helpline the
 * owner cleared (stored as '') stays cleared; one that is stored is never touched.
 */
export function helplineFromContact(
  settings: Stored | null | undefined,
): Pick<Stored, 'helplineNumbers' | 'helplineSource'> | null {
  if (!settings || settings.helplineNumbers !== undefined) return null;
  const phone = settings.humanContact?.phone?.trim() ?? '';
  if (!phone || !phoneIn(phone)) return null;
  return { helplineNumbers: helplineLines(phone), helplineSource: 'owner' };
}
