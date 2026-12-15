import { ListFieldType } from '../../enum/list.enum';
import { TEMPLATE_LISTS } from '../../templates/template-lists';
import { READY_MADE, type ReadyMadeList } from '../ready-made-lists';

/**
 * FX15 B-C7: "weekday after 4pm" was saved as "afternoon" in Appointment requests. A choice of
 * when to call, or when someone is free, keeps the person's words in a field beside it, in every
 * list that has one (FIX-14DEC P17 fixed the callback list only).
 */
const ALL: ReadyMadeList[] = [
  ...READY_MADE.flatMap((item) => item.lists),
  ...TEMPLATE_LISTS,
];

const isTimeChoice = (values: unknown): boolean =>
  Array.isArray(values) && values.includes('any time');

describe('a time choice keeps their words (FX15 B-C7)', () => {
  const withChoice = ALL.filter((list) =>
    list.fields.some(
      (f) =>
        f.type === ListFieldType.SELECT &&
        isTimeChoice((f.options as { values?: unknown })?.values),
    ),
  );

  it('finds the lists that ask when', () => {
    expect(withChoice.map((l) => l.key)).toEqual(
      expect.arrayContaining([
        'appointment_requests',
        'help_requests',
        'referrals',
      ]),
    );
  });

  it.each(withChoice.map((l) => [l.key, l] as const))(
    '%s has an "in their words" field the agent can fill',
    (_key, list) => {
      const words = list.fields.find(
        (f) => f.type === ListFieldType.TEXT && /in their words/.test(f.label),
      );
      expect(words).toBeDefined();
      expect(words!.agent_write).toBe(true);
    },
  );
});
