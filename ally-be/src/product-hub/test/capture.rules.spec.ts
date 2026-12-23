import { CAPTURE_LIMITS } from '../capture/capture.constants';
import {
  checkUnderstanding,
  cleanWords,
  contentWords,
  fallbackTitle,
  istDayStart,
  rankSimilar,
} from '../capture/capture.rules';

const TYPES = [
  { id: 't-feature', key: 'feature', name: 'Feature' },
  { id: 't-bug', key: 'bug', name: 'Bug' },
];

describe('capture rules', () => {
  describe('checkUnderstanding (code keeps only what checks out)', () => {
    it('keeps a current type, a title and an area', () => {
      expect(
        checkUnderstanding(
          JSON.stringify({
            title: '  "Quiz scores for funder reports" ',
            type: 'Feature',
            area: ' Courses  ›  Assessments ',
          }),
          TYPES,
        ),
      ).toEqual({
        title: 'Quiz scores for funder reports',
        typeId: 't-feature',
        area: 'Courses › Assessments',
      });
    });

    it("drops a type key that isn't one of Settings' current types", () => {
      expect(
        checkUnderstanding(
          JSON.stringify({ title: 'x', type: 'epic', area: '' }),
          TYPES,
        ),
      ).toEqual({ title: 'x', typeId: null, area: null });
    });

    it('survives broken or odd JSON without throwing', () => {
      for (const raw of ['', 'not json', '[]', 'null', '{"title": 3}']) {
        expect(checkUnderstanding(raw, TYPES)).toEqual({
          title: null,
          typeId: null,
          area: null,
        });
      }
    });

    it('caps a long title and area', () => {
      const out = checkUnderstanding(
        JSON.stringify({ title: 'a'.repeat(500), area: 'b'.repeat(500) }),
        TYPES,
      );
      expect(out.title!.length).toBe(CAPTURE_LIMITS.TITLE_MAX);
      expect(out.area!.length).toBe(CAPTURE_LIMITS.AREA_MAX);
    });
  });

  describe('fallbackTitle (nothing understood)', () => {
    it('takes the first sentence whole, with no "…" (hub-fixes 12-10)', () => {
      expect(
        fallbackTitle(
          'Trainers keep asking how to get quiz scores out. They screenshot it.',
        ),
      ).toBe('Trainers keep asking how to get quiz scores out');
      expect(
        fallbackTitle(
          'one two three four five six seven eight nine ten eleven twelve thirteen',
        ),
      ).toBe(
        'one two three four five six seven eight nine ten eleven twelve thirteen',
      );
      const long = `${'word '.repeat(40)}end`;
      const t = fallbackTitle(long);
      expect(t.length).toBeLessThanOrEqual(CAPTURE_LIMITS.TITLE_MAX);
      expect(t).not.toContain('…');
      expect(t.endsWith('word')).toBe(true);
    });
  });

  it('cleanWords refuses empty words and caps long ones', () => {
    expect(cleanWords('   ')).toBeNull();
    expect(cleanWords(42)).toBeNull();
    expect(cleanWords('x'.repeat(9000))!.length).toBe(CAPTURE_LIMITS.WORDS_MAX);
  });

  it('istDayStart is midnight IST', () => {
    // 2026-12-07 20:00 UTC is 2026-12-08 01:30 IST → day starts 2026-12-07 18:30 UTC.
    expect(istDayStart(new Date('2026-12-07T20:00:00Z')).toISOString()).toBe(
      '2026-12-07T18:30:00.000Z',
    );
    // 2026-12-07 10:00 UTC is 15:30 IST → day starts 2026-12-06 18:30 UTC.
    expect(istDayStart(new Date('2026-12-07T10:00:00Z')).toISOString()).toBe(
      '2026-12-06T18:30:00.000Z',
    );
  });

  describe('similar notes', () => {
    it('ignores stopwords and folds plurals', () => {
      expect([...contentWords('The quiz scores are in the reports')]).toEqual([
        'quiz',
        'score',
        'report',
      ]);
    });

    it('ranks overlapping notes first and leaves unrelated ones out', () => {
      const ranked = rankSimilar(
        'Trainers cannot get quiz scores out for funder reports',
        [
          { id: 'far', text: 'Login OTP takes too long on Jio' },
          {
            id: 'close',
            text: 'Quarterly funder report built by hand from quiz scores',
          },
          { id: 'one-word', text: 'Quiz retakes are slow on phones' },
        ],
      );
      expect(ranked.map((r) => r.id)).toEqual(['close']);
    });

    it('finds the same idea in other words, before ones that only share common words', () => {
      const ranked = rankSimilar(
        '[TEST] Learners doing a roleplay inside a course stop before the minimum time and only find out afterwards that it did not count. Show a countdown.',
        [
          {
            id: 'test-only',
            title: '[TEST] Course dashboard for learners',
            text: '[TEST] A learner in a course wants a dashboard of progress in the course',
          },
          {
            id: 'same',
            title: 'Courses: show roleplay minimum-duration countdown',
            text: 'Goal: reduce unnecessary reattempts by making course roleplay time rules visible. Who: learners attempting roleplays with a minimum duration. Today the rule is hidden, attempts end early and are repeated, supervisors get asked, and completion reports show failures nobody can explain.',
          },
          {
            id: 'course',
            title: 'Course articles are long',
            text: 'Learners skip articles in a course',
          },
        ],
      );
      expect(ranked[0].id).toBe('same');
    });

    it('returns at most three', () => {
      const text = 'funder report quiz score export';
      const ranked = rankSimilar(
        text,
        Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, text })),
      );
      expect(ranked).toHaveLength(CAPTURE_LIMITS.SIMILAR_MAX);
    });
  });
});
