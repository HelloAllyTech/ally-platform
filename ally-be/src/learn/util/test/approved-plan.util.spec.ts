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
