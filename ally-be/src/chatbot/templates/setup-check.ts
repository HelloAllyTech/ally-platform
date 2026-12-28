import type { SetupCheck, SetupQuestion } from './templates';

/**
 * The check a setup answer must pass before it is saved (25 Dec, build in minutes): the same one
 * for the Copilot and the form. It only stops an answer that can't be what was asked (a phone
 * question with no number in it); it never judges the wording.
 */
const PHONE = /\+?\d[\d\s\-()]{6,}\d/;
const HOURS =
  /\d|\b(always|all day|round the clock|every ?day|daily|week(day|end)s?|mon|tue|wed|thu|fri|sat|sun|morning|evening|night|सुबह|शाम|रोज़?|दिन|बजे|subah|shaam|roz|baje|सकाळी|संध्याकाळी|दररोज|वाजता)/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const LINK = /(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.[a-z]{2,}(\/\S*)?/i;

/** The check a question asks for: its own, or a phone question's. */
export const checkOf = (
  q: Pick<SetupQuestion, 'kind' | 'check'>,
): SetupCheck | null => q.check ?? (q.kind === 'phone' ? 'phone' : null);

/** The phone number in an answer, and nothing around it. */
export const phoneIn = (text: string): string | null =>
  text.match(PHONE)?.[0]?.trim() ?? null;

// COPY: needs approval (build in minutes, 25 Dec)
const ASK_AGAIN: Record<SetupCheck, string> = {
  phone: 'I need just the phone number, like +91 20 4860 2525.',
  hours: 'I need the days or times, like “every day, 9 am to 9 pm”.',
  email: 'I need an email address, like name@yourorg.org.',
  link: 'Paste a link here, or upload the files in What it knows.',
};

/** Null when the answer passes; otherwise the one line that says what is missing. */
export function failedCheck(
  check: SetupCheck | null,
  text: string,
): string | null {
  if (!check) return null;
  const ok =
    check === 'phone'
      ? PHONE.test(text)
      : check === 'hours'
        ? HOURS.test(text)
        : check === 'email'
          ? EMAIL.test(text)
          : LINK.test(text);
  return ok ? null : ASK_AGAIN[check];
}
