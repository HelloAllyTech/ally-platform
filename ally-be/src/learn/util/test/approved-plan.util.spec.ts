import {
  approvedOpeningLine,
  PLAN_MOMENTS_HEADING,
  PLAN_TEMPTATIONS_HEADING,
  shortenAtSentence,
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

    it('lets the generated part give way before a moment is cut short', () => {
      const body = 'Who he is and how he talks. '.repeat(40).trim();
      const moment = (n: number) =>
        `He says the pesticide is in the shed behind the house, moment number ${n}, and looks away.`;
      const moments = [1, 2, 3, 4, 5, 6].map(moment);
      const out = withPlanMoments(body, moments, []);
      expect(out.length).toBeLessThanOrEqual(1500);
      moments.forEach((m) => expect(out).toContain(`- ${m}`));
      expect(out).not.toContain('…');
    });

    it('drops a trainer note that has brackets of its own', () => {
      const body = 'Who he is and how he talks. '.repeat(45).trim();
      const moment =
        '"Maybe I can manage." (bring it in once you are "Ready to end"; it calls for follow-up (what will be done, by whom and when).)';
      const out = withPlanMoments(
        body,
        [1, 2, 3, 4, 5].map((n) => `${moment} ${n}`.replace(` ${n}`, '')),
        [],
      );
      expect(out).toContain('- "Maybe I can manage."');
      expect(out).not.toContain('by whom');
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

  describe('shortenAtSentence', () => {
    it('never leaves a quote open', () => {
      const text =
        'He is tired. He talks slowly. If asked about means say: "I have pesticide at home. It is in the shed." He looks away.';
      const out = shortenAtSentence(text, 80);
      expect(out).toBe('He is tired. He talks slowly.');
    });

    it('cuts after a sentence that ends inside a closed quote', () => {
      const text =
        'He says: "I am fine." Then he stops talking for a long while and looks down.';
      expect(shortenAtSentence(text, 40)).toBe('He says: "I am fine."');
    });
  });

  describe('approvedOpeningLine', () => {
    it('is one line without wrapping quotes', () => {
      expect(approvedOpeningLine('  "I don\'t know\n why I called."  ')).toBe(
        "I don't know why I called.",
      );
    });

    it('keeps the quotes of a line that quotes only part of itself', () => {
      const line = 'He looks down. "I don\'t know why I\'m here."';
      expect(approvedOpeningLine(line)).toBe(line);
      expect(
        approvedOpeningLine(
          '"Sometimes," he says, "I think it would be easier."',
        ),
      ).toBe('"Sometimes," he says, "I think it would be easier."');
    });

    it('closes a quote the line opened and never closed', () => {
      expect(approvedOpeningLine('He sighs. "It is all too much')).toBe(
        'He sighs. "It is all too much"',
      );
      expect(approvedOpeningLine('He sighs. “It is all too much')).toBe(
        'He sighs. “It is all too much”',
      );
    });
  });
});
