import { officialParts } from '../official-parts';
import {
  applyChoices,
  clashesOf,
  ClashUnresolved,
  pendingPartsOf,
  type BotHas,
} from '../pending-parts';
import type { ShelfPart } from '../part-format';
import { normalise } from '../../chatbot/exact-answers/exact-answer';

const part = (key: string): ShelfPart =>
  officialParts().find((p) => p.key === key)!.part;

const has = (over: Partial<BotHas> = {}): BotHas => ({
  lists: new Set(),
  rules: new Set(),
  session: false,
  questions: new Set(),
  ...over,
});

describe('MESH5 adding a part: clashes are shown, never merged', () => {
  const shifts = part('list:volunteer_shifts+shift_bookings');

  it('finds no clash on an empty bot', () => {
    expect(clashesOf(shifts, has())).toEqual([]);
    expect(applyChoices(shifts, has(), [])).toEqual(shifts);
  });

  it('a list already there is a clash with a suggested new name', () => {
    const clashes = clashesOf(
      shifts,
      has({ lists: new Set(['volunteer_shifts']) }),
    );
    expect(clashes).toEqual([
      expect.objectContaining({
        kind: 'list',
        key: 'volunteer_shifts',
        suggested: 'volunteer_shifts_2',
      }),
    ]);
    expect(() =>
      applyChoices(shifts, has({ lists: new Set(['volunteer_shifts']) }), []),
    ).toThrow(ClashUnresolved);
  });

  it('renaming a list carries every reference with it', () => {
    const bot = has({ lists: new Set(['volunteer_shifts']) });
    const out = applyChoices(shifts, bot, [
      { kind: 'list', key: 'volunteer_shifts', as: 'weekend_shifts' },
    ]);
    if (out.body.kind !== 'list') throw new Error('kind');
    expect(out.body.lists.map((l) => l.key)).toEqual([
      'weekend_shifts',
      'shift_bookings',
    ]);
    const relation = out.body.lists[1].fields.find(
      (f) =>
        f.type === 'relation' &&
        (f.options as { to?: string }).to !== 'contact',
    );
    expect((relation?.options as { to: string }).to).toBe('weekend_shifts');
  });

  it('refuses a rename onto a key that is taken', () => {
    const bot = has({ lists: new Set(['volunteer_shifts', 'taken']) });
    expect(() =>
      applyChoices(shifts, bot, [
        { kind: 'list', key: 'volunteer_shifts', as: 'taken' },
      ]),
    ).toThrow(ClashUnresolved);
  });

  it('a rule, a session and an exact answer clash too', () => {
    expect(
      clashesOf(
        part('rule:guides_only'),
        has({ rules: new Set(['guides_only']) }),
      )[0].kind,
    ).toBe('rule');
    const steps = officialParts().find(
      (p) => p.part.body.kind === 'steps',
    )!.part;
    expect(clashesOf(steps, has({ session: true }))[0].kind).toBe('session');
    const answers = part('exact_answers:supporters');
    const q =
      answers.body.kind === 'exact_answers'
        ? answers.body.answers[0].question
        : '';
    const bot = has({ questions: new Set([normalise(q)]) });
    const found = clashesOf(answers, bot);
    expect(found).toEqual([{ kind: 'exact_answer', question: q }]);
  });

  it('pending parts are always empty while the shelf is off', () => {
    const prev = process.env.MESH_SHELF_ENABLED;
    delete process.env.MESH_SHELF_ENABLED;
    expect(pendingPartsOf([{ part: shifts }])).toEqual([]);
    process.env.MESH_SHELF_ENABLED = 'true';
    expect(pendingPartsOf([{ part: shifts }])).toHaveLength(1);
    if (prev === undefined) delete process.env.MESH_SHELF_ENABLED;
    else process.env.MESH_SHELF_ENABLED = prev;
  });
});
