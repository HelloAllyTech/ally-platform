import { SetupAnswersService } from '../templates/setup-answers.service';

/** UX2: read first, then ask only what's missing. */
const TEMPLATE = {
  template: {
    setup: [
      { key: 'where', ask: 'Where are you?', kind: 'text', fills: [] },
      {
        key: 'tax',
        ask: 'Are gifts tax-deductible?',
        kind: 'yes_no',
        fills: [],
      },
      {
        key: 'roles',
        ask: 'What can volunteers do?',
        kind: 'choices',
        choices: ['Desk', 'Kitchen'],
        fills: [],
      },
    ],
  },
  version: 1,
};

const draft = (facts: unknown[]) =>
  ({
    id: 'd1',
    chatbotId: 'b1',
    draftConfig: { name: 'Ghar Ki Roti Food Bank' },
    learned: { facts },
  }) as never;

const FACTS = [
  {
    id: 'f1',
    section: 'location',
    text: 'Kothrud, Pune.',
    sourceUrl: 'https://gharkiroti.org/',
    sourceTitle: 'Home',
  },
  {
    id: 'f2',
    section: 'policies',
    text: 'Money gifts get 80G.',
    sourceUrl: 'kb://doc-1',
    sourceTitle: 'Ghar-Ki-Roti.pdf',
  },
];

function setup(answer: jest.Mock) {
  const ai = { setupAnswers: answer };
  const access = { assert: jest.fn().mockResolvedValue({}) };
  const registry = { byId: jest.fn().mockResolvedValue(TEMPLATE) };
  return {
    service: new SetupAnswersService(
      ai as never,
      access as never,
      registry as never,
    ),
    access,
  };
}

describe('SetupAnswersService', () => {
  it('answers from what was read, each with where it came from, in the question shape', async () => {
    const answer = jest.fn().mockResolvedValue({
      answers: [
        { key: 'where', answer: 'Kothrud, Pune', fact_ids: ['f1'] },
        { key: 'tax', answer: 'yes', fact_ids: ['f2', 'f2'] },
        { key: 'roles', answer: ['Desk'], fact_ids: ['f1'] },
        { key: 'ghost', answer: 'x', fact_ids: ['f1'] },
        { key: 'where', answer: 'uncited', fact_ids: ['f9'] },
      ],
      dropped: 0,
    });
    const { service, access } = setup(answer);
    const out = await service.answers(draft(FACTS), 'food_bank');
    expect(access.assert).toHaveBeenCalledWith('b1', 'owner');
    expect(out.read).toBe(2);
    expect(out.answers).toEqual([
      {
        key: 'where',
        value: 'Kothrud, Pune',
        sources: [{ title: 'Home', url: 'https://gharkiroti.org/' }],
      },
      {
        key: 'tax',
        value: true,
        sources: [{ title: 'Ghar-Ki-Roti.pdf', url: 'kb://doc-1' }],
      },
      {
        key: 'roles',
        value: ['Desk'],
        sources: [{ title: 'Home', url: 'https://gharkiroti.org/' }],
      },
    ]);
    expect(answer.mock.calls[0][0]).toMatchObject({
      business: 'Ghar Ki Roti Food Bank',
      facts: [
        { id: 'f1', text: 'Kothrud, Pune.' },
        { id: 'f2', text: 'Money gifts get 80G.' },
      ],
    });
  });

  it('nothing read: no call, every question is asked', async () => {
    const answer = jest.fn();
    const { service } = setup(answer);
    expect(await service.answers(draft([]), 'food_bank')).toEqual({
      answers: [],
      read: 0,
    });
    expect(answer).not.toHaveBeenCalled();
  });

  it('a failure (the builder off, a timeout) reads as nothing found, never a dead end', async () => {
    const { service } = setup(jest.fn().mockRejectedValue(new Error('404')));
    expect(await service.answers(draft(FACTS), 'food_bank')).toEqual({
      answers: [],
      read: 2,
    });
  });
});
