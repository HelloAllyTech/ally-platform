import type { WhatsAppBotSettings } from '../../whatsapp/type/whatsapp-settings.type';
import { helplineLines } from './phone-text';

export { helplineLines };

type HelplineSettings = Pick<
  WhatsAppBotSettings,
  'helplineNumbers' | 'helplineSource' | 'helplineConfirmedAt'
>;

/**
 * The assistant's own numbers a crisis reply may carry (Q4 G7, Round 7 S2: "You can also call:
 * 9920805299", a number not on the organisation's pages): only the owner's, confirmed in Safety.
 * A number a template or setup wrote waits for that confirmation; until then crisis replies carry
 * the pack's national numbers only. Values saved before Q4 have no source and count as the owner's.
 */
export function crisisHelplines(
  settings: Partial<HelplineSettings> | null | undefined,
): string {
  // TF1 round 2, S-1: only phone numbers (with a short label at most) ever reach a crisis reply,
  // whatever was stored.
  const numbers = helplineLines(settings?.helplineNumbers);
  if (!settings || !numbers) return '';
  if (!settings.helplineSource) return numbers;
  if (settings.helplineSource === 'owner') return numbers;
  return settings.helplineConfirmedAt ? numbers : '';
}

/** Whether the helpline waits for the owner's confirmation before crisis replies use it. */
export function helplineNeedsConfirming(settings: HelplineSettings): boolean {
  return (
    Boolean(helplineLines(settings.helplineNumbers)) &&
    !crisisHelplines(settings)
  );
}

/**
 * What the owner's save does to the helpline's source (Q4 G7): a number the owner changed, or
 * confirmed, is theirs; otherwise the stored source and confirmation stay as they were. A client
 * can never set the source or the confirmation itself.
 */
export function ownerHelplineFields(
  previous: Partial<HelplineSettings> | null | undefined,
  next: { helplineNumbers?: string | null; helplineConfirm?: boolean },
  now: Date,
): Pick<HelplineSettings, 'helplineSource' | 'helplineConfirmedAt'> {
  // Compared as crisis replies would give them (TF1 round 2, S-1), so cleaning a stored value is
  // never mistaken for the owner changing it.
  const before = helplineLines(previous?.helplineNumbers);
  const after =
    next.helplineNumbers === undefined
      ? before
      : helplineLines(next.helplineNumbers);
  if (after && (after !== before || next.helplineConfirm)) {
    return { helplineSource: 'owner', helplineConfirmedAt: now.toISOString() };
  }
  if (!after) return { helplineSource: null, helplineConfirmedAt: null };
  return {
    helplineSource: previous?.helplineSource ?? null,
    helplineConfirmedAt: previous?.helplineConfirmedAt ?? null,
  };
}

/** FX1 N31: India's lines on every stop screen, before the builder's own. */
// COPY: approved 3 Dec (FX1 N31)
export const INDIA_STOP_NUMBERS = ['112', 'Tele-MANAS 14416'];

/** FX15 B-C16: added for a good bot about children (`aboutChildren`), as the approved texts name it. */
export const CHILDLINE_STOP_NUMBER = 'Childline 1098';

/**
 * FX1 N31 (decided 3 Dec, replacing R6's "no India-only defaults" for these screens): the numbers
 * every screen that stops a person shows (sign-in, paused, limits, not on the list), in one order.
 * In India: 112, Tele-MANAS 14416, then the builder's confirmed numbers (any repeat of 112 or 14416
 * left out); elsewhere the builder's numbers alone. The findahelpline.com link always follows on
 * the screen. Null when there is nothing to call (the screen then gives its general line).
 */
export function stopScreenNumbers(
  settings:
    | (Partial<HelplineSettings> & { aboutChildren?: boolean })
    | null
    | undefined,
  india: boolean,
): string | null {
  const own = crisisHelplines(settings)
    .split(/\s*(?:,(?!\d)|;|\n|\s\/\s)\s*/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!india) return own.length ? own.join(', ') : null;
  // FX15 B-C16: a good bot about children adds Childline after the national numbers.
  const national = [
    ...INDIA_STOP_NUMBERS,
    ...(settings?.aboutChildren === true ? [CHILDLINE_STOP_NUMBER] : []),
  ];
  const digits = (text: string) => text.replace(/\D/g, '');
  const known = national.map(digits);
  const extra = own.filter(
    (line) =>
      !known.some((k) => digits(line) === k || digits(line).endsWith(k)),
  );
  return [...national, ...extra].join(', ');
}
