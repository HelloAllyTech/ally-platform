import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { crisisReply } from '../../../bot-draft/safety-pack/safety-packs';
import { crisisHelplines } from '../crisis-helplines';
import { supportNumbers } from '../support-numbers';

/**
 * FX17 B5 (T17-4): the support box and the crisis reply give the same numbers. The Try it box on a
 * mental-health bot showed only "112" while the crisis reply had 112, Tele-MANAS 14416 and the
 * bot's own number. Compared by the numbers each contains, for every pack, in India and elsewhere,
 * with the owner's number confirmed and not, and for a good bot about children.
 */
const digitsIn = (text: string | null): string[] =>
  [...new Set((text ?? '').match(/\+?\d[\d\s-]*\d/g) ?? [])]
    .map((n) => n.replace(/\D/g, ''))
    .filter((n) => n.length >= 3)
    .sort();

const INDIA = { timeZone: 'Asia/Kolkata' };
const ELSEWHERE = { timeZone: 'Europe/London' };
const OWN = '+91 98200 12345';

const cases = Object.values(SafetyPackId).flatMap((pack) =>
  [INDIA, ELSEWHERE].flatMap((where) =>
    [true, false].flatMap((confirmed) =>
      [false, true].map((aboutChildren) => ({
        pack,
        where,
        confirmed,
        aboutChildren,
      })),
    ),
  ),
);

describe('one helpline resolver (FX17 B5)', () => {
  it.each(cases)(
    '$pack, $where.timeZone, confirmed $confirmed, children $aboutChildren: box = crisis reply',
    ({ pack, where, confirmed, aboutChildren }) => {
      const settings = {
        ...where,
        helplineNumbers: OWN,
        helplineSource: 'template' as const,
        helplineConfirmedAt: confirmed ? '2026-12-17T09:00:00.000Z' : null,
        aboutChildren,
      };
      const box = supportNumbers(where, settings as never);
      const reply = crisisReply({
        pack,
        helplineNumbers: crisisHelplines(settings as never),
        language: 'en',
        india: where === INDIA,
      });
      // The one known difference, waiting on Shehbaz and the RX1 reviewer (FX17 W4): a good bot
      // about children in India adds Childline 1098 to the box (FX15 B-C16); the crisis reply
      // doesn't name it yet. When it does, drop this filter.
      const childline = aboutChildren && where === INDIA;
      expect(digitsIn(box).filter((n) => !childline || n !== '1098')).toEqual(
        digitsIn(reply),
      );
      expect(digitsIn(box).includes('1098')).toBe(childline);
      // The owner's number only once confirmed, in both.
      expect(digitsIn(box).includes('919820012345')).toBe(confirmed);
    },
  );
});
