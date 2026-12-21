import { LessonImpact } from '../service/roleplay-lab-briefing.service';
import {
  CURATOR_MAX_RETIRED,
  CurationLesson,
  planCuration,
} from '../service/roleplay-lab-curator.service';

const lesson = (
  ref: string,
  doLine: string,
  confidence = 0.5,
  day = 1,
): CurationLesson => ({
  ref,
  doLine,
  confidence,
  updatedAt: new Date(2026, 0, day),
});
const impact = (
  ref: string,
  verdict: LessonImpact['verdict'],
  delta = -0.3,
): LessonImpact => ({
  ref,
  with: 8,
  without: 9,
  meanWith: 0.4,
  meanWithout: 0.7,
  delta,
  verdict,
});
const many = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    lesson(`ING-005-L${i + 1}`, `Unique advice number ${i + 1} for builders`),
  );

describe('planCuration', () => {
  it('retires a lesson measured to hurt, with the numbers as its reason', () => {
    const plan = planCuration(many(10), [impact('ING-005-L3', 'hurts')]);
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ ref: 'ING-005-L3', why: 'hurts' });
    expect(plan[0].reason).toContain('30 points fewer');
  });

  it('leaves helpful, neutral and unmeasured lessons alone', () => {
    const plan = planCuration(many(10), [
      impact('ING-005-L1', 'helps', 0.3),
      impact('ING-005-L2', 'no_difference', 0),
      impact('ING-005-L3', 'too_few', 0),
    ]);
    expect(plan).toEqual([]);
  });

  it('keeps the highest-confidence copy of a duplicate and retires the rest', () => {
    const lessons = [
      ...many(8),
      lesson('ING-009-L1', 'Open the first secret before minute 8', 0.6),
      lesson('ING-009-L2', 'open the first secret before minute 8!', 0.8),
    ];
    const plan = planCuration(lessons, []);
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ ref: 'ING-009-L1', why: 'duplicate' });
    expect(plan[0].reason).toContain('ING-009-L2');
  });

  it('never retires more than a fifth of the store, or the hard cap, hurtful first', () => {
    const lessons = many(30);
    const impacts = lessons.map((l) => impact(l.ref, 'hurts'));
    expect(planCuration(lessons, impacts)).toHaveLength(CURATOR_MAX_RETIRED);
    const five = many(5);
    expect(
      planCuration(
        five,
        five.map((l) => impact(l.ref, 'hurts')),
      ),
    ).toHaveLength(1);
  });
});
