import {
  MINI_PRD_LIMITS,
  parseMiniPrd,
  prdSectionsText,
  REJECTED_PRD_LIMITS,
  withMiniPrd,
} from '../generator/mini-prd.rules';

/** 12-23: what a product owner reads before deciding on the Hub agent's draft. */
describe('mini PRD', () => {
  it('keeps short lines only, and reads none from an older ally-ai', () => {
    expect(parseMiniPrd(undefined)).toBeNull();
    expect(parseMiniPrd({ userStories: [], existing: 'x' })).toBeNull();
    expect(
      parseMiniPrd({
        userStories: [
          ' A learner  can pause. ',
          3,
          'x'.repeat(MINI_PRD_LIMITS.TEXT_MAX + 1),
        ],
        existing: Array.from({ length: 9 }, (_, i) => `Fact ${i}`),
      }),
    ).toEqual({
      userStories: ['A learner can pause.'],
      existing: ['Fact 0', 'Fact 1', 'Fact 2', 'Fact 3', 'Fact 4'],
      notIncluded: [],
    });
  });

  it('puts what was approved into the PRD the Roadmap shows', () => {
    const sections = { problem: 'Slow.', scope: 'Web only.' };
    expect(withMiniPrd(sections, null)).toBe(sections);
    expect(
      withMiniPrd(sections, {
        userStories: ['A learner can pause.'],
        existing: ['Pause exists on web.'],
        notIncluded: ['Mobile.'],
      }),
    ).toEqual({
      problem: 'Slow.',
      userStory: '- A learner can pause.',
      existing: '- Pause exists on web.',
      scope: 'Web only.\n\n**Not included**\n\n- Mobile.',
    });
  });

  it('packs a rejected PRD as text, in reading order and cut to size', () => {
    const text = prdSectionsText({
      userStory: '- A',
      summary: 'S',
      problem: 'P',
    });
    expect(text.split('\n')[0]).toMatch(/: S$/);
    expect(text.indexOf('P')).toBeLessThan(text.lastIndexOf('- A'));
    expect(prdSectionsText({ problem: 'x'.repeat(9000) })).toHaveLength(
      REJECTED_PRD_LIMITS.PRD_MAX_CHARS,
    );
  });
});
