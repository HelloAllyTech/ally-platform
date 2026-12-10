import {
  dryRunReport,
  exactAnswersFromOwnerCases,
  planOwnerAnswersMove,
} from '../migrate-owner-answers';

describe('moving owner answers to exact answers (OX1 §3, E17)', () => {
  it('takes each owner-answered question, joining its facts into one answer', () => {
    const items = exactAnswersFromOwnerCases(
      [
        {
          id: '0b3c2a51-aaaa-bbbb-cccc-000000000001',
          question: 'Can you tell me about your cancellation policy?',
          facts: ['We offer cancellation', 'up to 30 minutes before.'],
        },
      ],
      null,
    );
    expect(items).toEqual([
      {
        id: 'ea_m_0b3c2a51aa',
        question: 'Can you tell me about your cancellation policy?',
        wordings: [],
        answers: {
          en: 'We offer cancellation up to 30 minutes before.',
        },
        on: true,
        origin: 'migrated',
      },
    ]);
  });

  it('keeps the first of two same questions, and skips empty answers', () => {
    const items = exactAnswersFromOwnerCases(
      [
        { id: 'a1', question: 'Is there parking?', facts: ['Yes, free.'] },
        { id: 'a2', question: 'is there parking', facts: ['No.'] },
        { id: 'a3', question: 'Do you take UPI?', facts: [] },
      ],
      null,
    );
    expect(items.map((i) => i.answers.en)).toEqual(['Yes, free.']);
  });

  it('never makes an exact answer of a question the crisis rules catch (E16)', () => {
    expect(
      exactAnswersFromOwnerCases(
        [
          {
            id: 'a1',
            question: 'What if I keep hurting myself on purpose?',
            facts: ['Call us.'],
          },
        ],
        'mental_health',
      ),
    ).toEqual([]);
  });
});

describe('the dry run (checkpoint answer 2)', () => {
  const query = jest.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes('FROM chatbots c')) {
      return [
        {
          id: 'b1',
          name: 'Amaha',
          status: 'live',
          safetyPack: null,
          draftId: 'd1',
        },
        {
          id: 'b2',
          name: 'Sunrise',
          status: 'draft',
          safetyPack: null,
          draftId: 'd2',
        },
      ];
    }
    const questions =
      params?.[0] === 'b1' ? ['Q1?', 'Q2?', 'Q3?', 'Q4?'] : ['D1?'];
    return questions.map((question, n) => ({
      id: `${params?.[0]}-${n}`,
      question,
      facts: ['An answer.'],
    }));
  });

  it('plans what the migration writes, marking live good bots', async () => {
    const plans = await planOwnerAnswersMove(query);
    expect(plans.map((p) => [p.name, p.live, p.items.length])).toEqual([
      ['Amaha', true, 4],
      ['Sunrise', false, 1],
    ]);
  });

  it('reports live good bots with their first questions, drafts as a count', async () => {
    const report = dryRunReport(await planOwnerAnswersMove(query));
    expect(report).toContain('DRY RUN, nothing written.');
    expect(report).toContain('Live good bots: 1, exact answers: 4.');
    expect(report).toContain('Draft good bots: 1, exact answers: 1.');
    expect(report).toContain('Amaha (b1, live): 4 exact answers');
    expect(report).toContain('  - Q3?');
    expect(report).not.toContain('  - Q4?');
    expect(report).toContain('  … and 1 more');
    expect(report).not.toContain('Sunrise (');
  });
});
