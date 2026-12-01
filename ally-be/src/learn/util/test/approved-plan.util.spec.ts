import {
  approvedOpeningLine,
  PLAN_MOMENTS_HEADING,
  PLAN_TEMPTATIONS_HEADING,
  withPlanMoments,
} from '../approved-plan.util';

describe('approved plan', () => {
  describe('withPlanMoments', () => {
    it('lists the moments and temptations at the end of the role instruction', () => {
      const out = withPlanMoments(
        'You are Meera.',
        ['Mentions not sleeping'],
        ['Asks what she should do'],
      );
      expect(out).toBe(
        `You are Meera.\n\n${PLAN_MOMENTS_HEADING}\n- Mentions not sleeping\n` +
          `${PLAN_TEMPTATIONS_HEADING}\n- Asks what she should do`,
      );
    });

    it('leaves the role instruction alone with no moments, or when they are already listed', () => {
      expect(withPlanMoments('You are Meera.', [], [])).toBe('You are Meera.');
      const once = withPlanMoments('You are Meera.', ['A']);
      expect(withPlanMoments(once, ['A'])).toBe(once);
    });

    it('keeps most of the generated part when the moments are long: notes go first, then words', () => {
      const body = 'Who she is and how she talks. '.repeat(40).trim();
      const long = (n: number) =>
        `Says something quite specific and emotional, number ${n}, at some length so it takes room. `.repeat(
          2,
        ) + '(opportunity to reflect the feeling behind it).';
      const out = withPlanMoments(
        body,
        [1, 2, 3, 4].map(long),
        [5, 6, 7].map(long),
      );
      expect(out.length).toBeLessThanOrEqual(1500);
      const [generated, section] = out.split('\n\n');
      expect(generated.length).toBeGreaterThanOrEqual(600);
      expect(section).not.toContain('(opportunity');
      expect(section.split('\n- ')).toHaveLength(1 + 4 + 3 - 1 + 1);
    });

    it('drops a trainer note after a dash, and keeps a dash in what the character says', () => {
      const body = 'Who she is and how she talks. '.repeat(45).trim();
      const out = withPlanMoments(
        body,
        [
          'Caller says she is trying to hold it together — opens chance to reflect tiredness and overwhelm, at some length so the section is over budget for sure.',
          'Says “I’m fine — really” and changes the subject quickly while sounding very tired today.',
        ].concat(
          Array(4).fill(
            'Caller discloses, quietly: “I skip meals so my kids can eat” — a core moment to mirror emotion and validate without fixing immediately.',
          ),
        ),
      );
      expect(out).toContain(
        '- Caller says she is trying to hold it together\n',
      );
      expect(out).toContain('“I’m fine — really”');
      expect(out).toContain(
        '- Caller discloses, quietly: “I skip meals so my kids can eat”\n',
      );
      expect(out).not.toContain('core moment');
    });

    it('shortens the generated part at a sentence end so the moments always fit', () => {
      const body = 'This is one sentence. '.repeat(100).trim();
      const out = withPlanMoments(body, ['Mentions not sleeping'], [], 300);
      expect(out.length).toBeLessThanOrEqual(300);
      expect(out).toContain('- Mentions not sleeping');
      expect(out.split('\n\n')[0].endsWith('.')).toBe(true);
    });
  });

  describe('approvedOpeningLine', () => {
    it('is one line without wrapping quotes', () => {
      expect(approvedOpeningLine('  "I don\'t know\n why I called."  ')).toBe(
        "I don't know why I called.",
      );
    });
  });
});
