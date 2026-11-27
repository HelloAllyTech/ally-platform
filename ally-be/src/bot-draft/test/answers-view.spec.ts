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
});
