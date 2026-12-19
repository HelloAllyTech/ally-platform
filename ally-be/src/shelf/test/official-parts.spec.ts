import { officialParts, ANSWER_TO_FILL } from '../official-parts';
import { validatePart } from '../validate-part';

describe('MESH5 official shelf from the templates', () => {
  const parts = officialParts();
  const byKind = (k: string) => parts.filter((p) => p.part.body.kind === k);

  it('seeds the approved Step 0 list', () => {
    const lists = byKind('list');
    // Every list a built-in template uses, grouped where one points at another.
    const keys = lists.flatMap((p) =>
      p.part.body.kind === 'list' ? p.part.body.lists.map((l) => l.key) : [],
    );
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual(
      expect.arrayContaining([
        'volunteer_shifts',
        'shift_bookings',
        'callback_requests',
        'services',
      ]),
    );
    // Shift bookings travel with the shifts they point at, shifts first.
    const shifts = lists.find((p) => p.key.includes('shift_bookings'))!;
    expect(shifts.key).toBe('list:volunteer_shifts+shift_bookings');

    expect(byKind('steps').length).toBeGreaterThanOrEqual(8);
    expect(
      byKind('rule')
        .map((p) => p.key)
        .sort(),
    ).toEqual([
      'rule:figures_from_sources',
      'rule:guides_only',
      'rule:no_eligibility_verdict',
      'rule:one_question',
      'rule:outside_hours',
    ]);
    expect(
      byKind('exact_answers')
        .map((p) => p.key)
        .sort(),
    ).toEqual(['exact_answers:supporters', 'exact_answers:wellbeing_pulse']);
    expect(byKind('helper')).toHaveLength(4);
  });

  it('marks every part from a safety-pack template as needing a clinician', () => {
    const need = (key: string) =>
      parts.find((p) => p.key === key)!.needsClinician;
    expect(need('list:callback_requests')).toBe(true);
    expect(need('rule:one_question')).toBe(true);
    expect(need('rule:guides_only')).toBe(false);
    expect(need('exact_answers:supporters')).toBe(false);
    expect(need('exact_answers:wellbeing_pulse')).toBe(true);
    expect(byKind('steps').every((p) => p.needsClinician)).toBe(true);
    expect(byKind('helper').every((p) => !p.needsClinician)).toBe(true);
  });

  it('never takes a safety rule or anything from the care-team template', () => {
    expect(parts.some((p) => p.key.includes('never_diagnose'))).toBe(false);
    expect(parts.some((p) => p.key.includes('upset_support'))).toBe(false);
    expect(parts.some((p) => p.from.includes('care_team'))).toBe(false);
  });

  it('every official part passes the one validator', () => {
    for (const o of parts) {
      expect({
        key: o.key,
        problems: validatePart(o.part, { by: 'ally' }),
      }).toEqual({
        key: o.key,
        problems: [],
      });
    }
  });

  it('leaves the answer of an official exact answer to the builder', () => {
    const p = parts.find((x) => x.key === 'exact_answers:supporters')!;
    if (p.part.body.kind !== 'exact_answers') throw new Error('kind');
    expect(
      p.part.body.answers.every((a) => a.answers.en === ANSWER_TO_FILL),
    ).toBe(true);
  });

  it('carries no sample contact from the templates’ tests', () => {
    const text = JSON.stringify(parts);
    expect(text).not.toMatch(/98200\s?12345/);
    expect(text).not.toMatch(/partnerships@yourorg\.org/);
  });

  it('is the same on every run', () => {
    expect(JSON.stringify(officialParts())).toBe(JSON.stringify(parts));
  });
});
