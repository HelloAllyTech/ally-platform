import { TEMPLATES } from '../../chatbot/templates/templates';
import { answersView } from '../home/answers';

/** UX2 (§3, P5): every answer kept, as typed, with what it really became. */
const supporters = TEMPLATES.find((t) => t.id === 'supporters')!;

describe('answersView', () => {
  it('says what each answer became, from the install plan itself', () => {
    const view = answersView(supporters, {
      give: 'UPI - scan the code at the office\nFood - rice and dal at the Kothrud desk',
      tax: 'Money gifts get 80G. Food and clothes do not.',
      activities: 'Desk, Kitchen, Pickup',
    });
    const by = Object.fromEntries(view.map((v) => [v.key, v]));
    expect(by.give.answer).toContain('UPI - scan the code');
    expect(by.give.became).toEqual([
      expect.objectContaining({ kind: 'entries', list: 'ways_to_give', n: 2 }),
    ]);
    expect(by.tax.became.map((b) => b.kind)).toEqual(['field', 'fact']);
    expect(by.activities.became).toEqual([
      expect.objectContaining({ kind: 'options', n: 3 }),
      { kind: 'fact' },
    ]);
  });

  it('a skipped question is kept as skipped, with nothing claimed', () => {
    const view = answersView(supporters, { give: '' });
    expect(view.every((v) => v.answer === null && v.became.length === 0)).toBe(
      true,
    );
  });

  it('an answer no row could be made from is kept and said so, never replaced by a sample', () => {
    const view = answersView(supporters, { give: 'We never accept cash' });
    expect(view.find((v) => v.key === 'give')).toMatchObject({
      answer: 'We never accept cash',
      became: [{ kind: 'not_turned', list: 'ways_to_give' }],
    });
  });

  // UX2 (§3, P5): Meera's shifts, typed as a sentence, can become entries of Volunteer shifts.
  const MEERA =
    'Tue Thu Sat mornings at the desk, kitchen every day 10:30 to 2:30, pickups on weekends';

  it('offers to turn a shifts answer into Volunteer shifts', () => {
    const view = answersView(supporters, { shifts: MEERA });
    expect(view.find((v) => v.key === 'shifts')).toMatchObject({
      answer: MEERA,
      became: [{ kind: 'fact' }],
      rows: { list: 'volunteer_shifts', listName: 'Volunteer shifts' },
    });
  });

  it('once added, says what it became and offers nothing more', () => {
    const view = answersView(supporters, {
      shifts: MEERA,
      _rows_added: { shifts: 12 },
    } as never);
    const shifts = view.find((v) => v.key === 'shifts')!;
    expect(shifts.rows).toBeUndefined();
    expect(shifts.became).toContainEqual(
      expect.objectContaining({
        kind: 'entries',
        list: 'volunteer_shifts',
        n: 12,
      }),
    );
  });

  it('offers an answer no row could be made from to its own list', () => {
    const view = answersView(supporters, { give: 'We never accept cash' });
    expect(view.find((v) => v.key === 'give')?.rows).toEqual({
      list: 'ways_to_give',
      listName: 'Ways to give',
    });
  });

  // UX3 (U2): answered later from Your answers, only its notes were written, so only that is said.
  it('an answer given later claims only what was written: its note, and entries still to add', () => {
    const view = answersView(supporters, {
      give: 'UPI - scan the code at the office',
      tax: 'Money gifts get 80G.',
      activities: 'Desk, Kitchen',
      _answered_later: ['give', 'tax', 'activities'],
    } as never);
    const by = Object.fromEntries(view.map((v) => [v.key, v]));
    // Entries weren't made: offered, not claimed.
    expect(by.give.became).toEqual([
      expect.objectContaining({ kind: 'not_turned', list: 'ways_to_give' }),
    ]);
    expect(by.give.rows).toEqual({
      list: 'ways_to_give',
      listName: 'Ways to give',
    });
    // The field and the choices weren't set: only the note is claimed.
    expect(by.tax.became).toEqual([{ kind: 'fact' }]);
    expect(by.activities.became).toEqual([{ kind: 'fact' }]);
  });
});
