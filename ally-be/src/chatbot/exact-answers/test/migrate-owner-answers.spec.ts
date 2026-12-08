import { exactAnswersFromOwnerCases } from '../migrate-owner-answers';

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
