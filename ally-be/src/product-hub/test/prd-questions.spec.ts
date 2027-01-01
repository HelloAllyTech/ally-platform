import { cardProblem } from '../decision-cards/decision-cards.rules';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import {
  answerText,
  type AskAbout,
  draftOfRef,
  PRD_QUESTION_SOURCE,
  PRD_QUESTIONS,
  questionCard,
  readQuestions,
  rewriteComment,
  withRefs,
  workBlock,
} from '../prd-questions/prd-questions.rules';
import { HubPrdQuestionsService } from '../prd-questions/prd-questions.service';
import { MemoryCards } from './decision-cards.fake';

jest.mock('src/logger/logger.service', () => ({
  LoggerService: {
    getInstance: () => ({
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    }),
  },
}));

const OWNER = 1;
const item = (id: string, over: Partial<AskAbout> = {}): AskAbout => ({
  id,
  title: `Bed signs ${id}`,
  summary: 'Nurses miss beds.',
  state: 'candidate',
  problem: null,
  onePage: null,
  doubts: null,
  ...over,
});
const page = {
  bet: {
    build: 'A sign',
    who: 'night staff',
    by: '2027-03-01',
    because: 'They look up.',
    result: {
      what: 'beds missed',
      unit: 'a week',
      from: null,
      to: null,
      collect: 'Count for two weeks.',
    },
  },
  objection: { text: 'Too many signs.', answer: 'One each.' },
  critic: { open: ['Say how big the step is.'], doubted: false },
} as unknown as AskAbout['onePage'];
const prd = (id: string) => item(id, { state: 'with_owner', onePage: page });

const WORDS =
  'apple river stone cloud tiger piano lemon chair forest window bridge candle garden hammer island jacket kettle ladder mirror needle orange pencil quartz rabbit saddle ticket umbrella violin walnut yellow'.split(
    ' ',
  );
/** A question with no words in common with another one. */
let next = 0;
const q = (about: string, over: object = {}) => {
  const at = (next = (next + 3) % WORDS.length);
  return {
    about,
    question: `${[0, 1, 2].map((i) => WORDS[(at + i) % WORDS.length] + about).join(' ')} ${WORDS[at]}${++next}?`,
    why: 'It sets the size.',
    options: [
      { label: 'Nights', means: 'Built for nights.' },
      { label: 'Days', means: 'Built for days.' },
    ],
    ...over,
  };
};
const json = (...questions: object[]) => JSON.stringify({ questions });

describe('questions that make PRDs better (12-30): the rules', () => {
  const refs = withRefs([prd('a'), item('b')]);

  it('shows PRDs and ideas by a short name, with what is weak in them, and never an id', () => {
    const block = workBlock(withRefs([prd('uuid-1'), item('uuid-2')]));
    expect(block).toContain('[P1]');
    expect(block).toContain('[I1]');
    expect(block).toContain('no number for today');
    expect(block).toContain('Say how big the step is.');
    expect(block).not.toMatch(/uuid-\d\]/);
  });

  it('keeps a question about what it was shown, or about the product', () => {
    const out = readQuestions(json(q('P1'), q('I1'), q('general')), refs, []);
    expect(out.map((x) => [x.draftId, x.waits])).toEqual([
      ['a', true],
      ['b', false],
      [null, false],
    ]);
  });

  it.each([
    ['not JSON', 'sorry'],
    ['about nothing it was shown', json(q('P9'))],
    ['no question mark', json(q('P1', { question: 'Tell me about beds' }))],
    [
      'two at once',
      json(q('P1', { question: 'Which beds are missed? And when?' })),
    ],
    [
      'one answer beside "not sure"',
      json(q('P1', { options: [{ label: 'Yes' }, { label: 'Not sure' }] })),
    ],
  ])('drops one that is %s', (_, raw) => {
    expect(readQuestions(raw, refs, [])).toEqual([]);
  });

  it('never asks the same twice, and at most two about one PRD', () => {
    const one = 'Which wards miss the most beds at night?';
    const again = { question: 'Which wards miss most beds at night?' };
    expect(
      readQuestions(json(q('P1', again)), refs, [{ text: one, answer: null }]),
    ).toEqual([]);
    expect(
      readQuestions(json(q('P1', { question: one }), q('I1', again)), refs, []),
    ).toHaveLength(1);
    expect(
      readQuestions(json(q('P1'), q('P1'), q('P1')), refs, []),
    ).toHaveLength(2);
    expect(
      readQuestions(json(q('P1'), q('P1')), refs, [], new Map([['a', 1]])),
    ).toHaveLength(1);
  });

  it('makes a card Decisions takes, which says what the answer does', () => {
    const [waits, idea, general] = readQuestions(
      json(q('P1'), q('I1'), q('general')),
      refs,
      [],
    ).map((x, i) => questionCard(x, OWNER, `${i}`));
    for (const c of [waits, idea, general]) expect(cardProblem(c)).toBeNull();
    expect(waits.context).toContain('written again with your answer');
    expect(idea.context).toContain('goes into its PRD');
    expect(general.context).toContain('Every PRD');
    expect(draftOfRef(waits.externalRef)).toBe('a');
    expect(draftOfRef(general.externalRef)).toBeNull();
  });

  it('reads an answer as words', () => {
    const options = [{ key: 'a1', label: 'Nights.' }];
    expect(answerText(options, { optionKey: 'a1' })).toBe('Nights.');
    expect(answerText(options, { optionKey: 'a1', text: 'Mostly' })).toBe(
      'Nights. Mostly',
    );
    expect(answerText(options, { text: ' About ten ' })).toBe('About ten');
    expect(answerText(options, { notSure: true })).toBeNull();
    expect(answerText(options, { notSure: true, text: 'Ask Sam' })).toBe(
      'Ask Sam',
    );
  });

  it('keeps the comment inside its limit', () => {
    const said = Array.from({ length: 4 }, () => ({
      asked: 'Which?',
      answer: 'x'.repeat(900),
    }));
    expect(rewriteComment(said, 2000).length).toBeLessThanOrEqual(2000);
    expect(rewriteComment([said[0]], 200)).toHaveLength(200);
  });
});

describe('questions that make PRDs better (12-30): kept in hand', () => {
  const NOW = new Date('2026-12-30T06:00:00Z');

  function setup(
    over: {
      enabled?: boolean;
      metrics?: unknown[];
      hub?: boolean;
      cap?: number;
      plan?: Record<string, unknown>;
    } = {},
  ) {
    const cards = new MemoryCards();
    const toggles = { hasToggle: async () => over.hub ?? true };
    const decisionCards = new DecisionCardsService(cards, toggles as never);
    const work = [prd('a'), item('b'), item('c'), item('d'), item('e')];
    const drafts = new Map(
      work.map((w) => [w.id, { ...w, questions: [] as { answer: unknown }[] }]),
    );
    const answered = (key: string) =>
      cards.rows
        .filter(
          (r) => r.status === 'answered' && r.externalRef.split(':')[0] === key,
        )
        .reverse();
    const store = {
      askAbout: async () => work,
      earlier: async () =>
        cards.rows.map(({ title, options, answer, answeredAt }) => ({
          title,
          options,
          answer,
          answeredAt,
        })),
      answered: async (id: string | null) => answered(id ?? 'general'),
      stale: async () =>
        cards.rows
          .filter((r) => {
            const id = draftOfRef(r.externalRef);
            return r.status === 'open' && id && !drafts.has(id);
          })
          .map((r) => r.externalRef),
      waitingDecision: async () => 'decision',
    };
    const writer = {
      write: jest.fn(async () =>
        json(
          q('general'),
          q('general'),
          ...['P1', 'I1', 'I2', 'I3', 'I4'].flatMap((r) => [q(r), q(r)]),
        ),
      ),
    };
    const decide = jest.fn(
      async (
        _id: string,
        _draft: string,
        _claim: { feedback: string; reason: string },
        then: (m: unknown) => Promise<unknown>,
      ) => ({ out: await then({}) }),
    );
    const sendBack = jest.fn(async () => true);
    const service = new HubPrdQuestionsService(
      store as never,
      writer,
      decisionCards,
      { ownerIds: async () => [OWNER], decideGenerated: decide } as never,
      {
        settingsRaw: async () => ({
          enabled: over.enabled ?? true,
          ...(over.cap === undefined ? {} : { monthlyCapUsd: over.cap }),
        }),
        spentSince: async () => 0,
        lastPlan: async () => over.plan ?? null,
        names: async () => new Map([[OWNER, 'Sam']]),
        withQuestions: async (
          id: string,
          fn: (d: unknown) => Promise<{ questions?: never[]; out: unknown }>,
        ) => {
          const d = drafts.get(id);
          if (!d) return null;
          const { questions, out } = await fn(d);
          if (questions) d.questions = questions;
          return out;
        },
      } as never,
      { sendBack } as never,
      {
        current: async () =>
          over.metrics ?? [
            { name: 'Beds', value: 1, unit: '%', direction: 'up', how: '' },
          ],
      } as never,
      toggles as never,
    );
    service.onModuleInit();
    const open = () => cards.rows.filter((r) => r.status === 'open');
    const about = (key: string) =>
      open().filter((r) => r.externalRef.startsWith(`${key}:`));
    return {
      cards,
      decisionCards,
      drafts,
      writer,
      decide,
      sendBack,
      service,
      open,
      about,
    };
  }
  const settle = () => new Promise((r) => setTimeout(r, 5));

  it('keeps ten in hand, and writes more only when few are left', async () => {
    const t = setup();
    await t.service.advance(NOW);
    expect(t.open()).toHaveLength(PRD_QUESTIONS.IN_HAND);
    await t.service.advance(NOW);
    expect(t.writer.write).toHaveBeenCalledTimes(1);
    // Answering three brings the next ones without waiting for the tick.
    for (const c of t.open().slice(0, 3)) {
      await t.decisionCards.answer(OWNER, c.id, { optionKey: 'a1' });
      await settle();
    }
    expect(t.writer.write).toHaveBeenCalledTimes(2);
    expect(t.open()).toHaveLength(PRD_QUESTIONS.IN_HAND);
  });

  it.each([
    ['the Hub agent is off', { enabled: false }],
    ['there is no metric, so no PRD', { metrics: [] }],
    ['they have no Hub', { hub: false }],
  ])('asks nothing when %s', async (_, over) => {
    const t = setup(over);
    await t.service.advance(NOW);
    expect(t.writer.write).not.toHaveBeenCalled();
  });

  it('waits a while after a try that brought none', async () => {
    const t = setup();
    t.writer.write.mockRejectedValueOnce(new Error('timeout'));
    await t.service.advance(NOW);
    await t.service.advance(NOW);
    expect(t.writer.write).toHaveBeenCalledTimes(1);
    await t.service.advance(new Date(+NOW + PRD_QUESTIONS.RETRY_MS));
    expect(t.open()).toHaveLength(PRD_QUESTIONS.IN_HAND);
  });

  it('gives an answer about an idea to its PRD', async () => {
    const t = setup();
    await t.service.advance(NOW);
    const [card] = t.about('b');
    await t.decisionCards.answer(OWNER, card.id, { text: 'Ten a week' });
    expect(t.drafts.get('b')!.questions).toEqual([
      expect.objectContaining({
        id: card.id,
        kind: 'answer',
        status: 'answered',
        answer: expect.objectContaining({ text: 'Ten a week', name: 'Sam' }),
      }),
    ]);
    expect(t.decide).not.toHaveBeenCalled();
  });

  it('writes a waiting PRD again once its last question is answered, with every answer', async () => {
    const t = setup();
    await t.service.advance(NOW);
    const [one, two] = t.about('a');
    await t.decisionCards.answer(OWNER, one.id, { optionKey: 'a1' });
    expect(t.decide).not.toHaveBeenCalled();
    await t.decisionCards.answer(OWNER, two.id, { optionKey: 'a2' });
    expect(t.decide).toHaveBeenCalledTimes(1);
    const { feedback, reason } = t.decide.mock.calls[0][2];
    expect(reason).toBe('sent_back');
    expect(feedback).toContain('Nights');
    expect(feedback).toContain('Days');
    expect(t.sendBack).toHaveBeenCalledTimes(1);
  });

  it('changes nothing when they are not sure', async () => {
    const t = setup();
    await t.service.advance(NOW);
    for (const c of [...t.about('a'), ...t.about('general')])
      await t.decisionCards.answer(OWNER, c.id, { notSure: true });
    expect(t.drafts.get('a')!.questions).toEqual([]);
    expect(t.decide).not.toHaveBeenCalled();
    expect(await t.service.said()).toEqual([]);
  });

  it('tells every write-up what was said about the product as a whole', async () => {
    const t = setup();
    await t.service.advance(NOW);
    const [card] = t.about('general');
    await t.decisionCards.answer(OWNER, card.id, { optionKey: 'a1' });
    expect(await t.service.said()).toEqual([
      { asked: card.title, answer: 'Nights', on: expect.any(String) },
    ]);
  });

  it('asks first what the last plan could not settle about the strategy, once', async () => {
    const conflict = {
      statementIds: ['a', 'b'],
      pullsApart: 'Two first customers.',
      readingForNow: 'Training centres.',
      question: 'Who should we win first this quarter?',
      answers: ['Training centres', 'Helplines'],
    };
    const w = setup({
      plan: { strategy: { conflicts: [conflict, { question: 'Broken?' }] } },
    });
    await w.service.advance(NOW);
    const asked = () =>
      w.cards.rows.filter((c) => c.title === conflict.question);
    expect(asked()).toHaveLength(1);
    expect(asked()[0].context).toContain('For now: Training centres.');
    expect(asked()[0].context).toContain('the next plan');
    expect(asked()[0].options.map((o: { label: string }) => o.label)).toEqual(
      conflict.answers,
    );
    await w.service.advance(new Date(+NOW + 60 * 60_000));
    expect(asked()).toHaveLength(1);
  });

  it('takes back a question about a PRD that was decided', async () => {
    const t = setup();
    await t.service.advance(NOW);
    t.drafts.delete('a');
    await t.decisionCards.count(OWNER);
    expect(t.about('a')).toEqual([]);
    expect(t.cards.rows.every((r) => r.source === PRD_QUESTION_SOURCE)).toBe(
      true,
    );
  });
});
