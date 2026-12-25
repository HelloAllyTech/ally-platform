import {
  answerRef,
  parseHeld,
  parseLessons,
  parseStopped,
  pickExamples,
  readStop,
  stopReason,
} from '../generator/ask.rules';
import { askedToday, leftOutToday } from '../generator/generator.rules';
import type { GateContext } from '../generator/generator.rules';

/** 12-25: what a run hands in about ideas it asks about, ideas an answer ended, and lessons. */
const D = '11111111-1111-4111-8111-111111111111';
const Q = '22222222-2222-4222-8222-222222222222';
const NOTE = '33333333-3333-4333-8333-333333333333';
const ANSWER = answerRef(D, Q);

const ctx = {
  runId: 'r1',
  notes: new Map([[NOTE, { person: true, authorUserId: 3 }]]),
  people: new Set([1]),
  candidates: new Map([[D, 'setup']]),
  answers: new Map([[ANSWER, 3]]),
  signalRefs: new Set<string>(),
  decisionIds: new Set<string>(),
  opportunityCodes: new Set<string>(),
} as unknown as GateContext;

const held = (over = {}, q = {}) => ({
  candidateDraftId: D,
  title: 'Shorter first-run setup',
  questions: [
    {
      text: 'Who else has seen this?',
      proposedAnswers: ['Others', 'Only me'],
      recipients: [
        { userId: 3, why: 'author' },
        { userId: 99, why: 'author' },
      ],
      ...q,
    },
  ],
  waiting: { kind: 'evidence', missing: 'Who else has it.' },
  ...over,
});

describe('ideas held to ask a person', () => {
  it('keeps only people the run was given', () => {
    expect(parseHeld([held()], ctx)[0]).toMatchObject({
      draftId: D,
      questions: [{ recipients: [{ userId: 3, why: 'author' }] }],
      waiting: { kind: 'evidence', understood: null, unsure: [] },
    });
  });

  it.each([
    ['another idea', held({ candidateDraftId: Q })],
    ['an unknown kind', held({ waiting: { kind: 'x', missing: 'm' } })],
    ['nothing missing', held({ waiting: { kind: 'goal', missing: ' ' } })],
    ['no question', held({ questions: [] })],
    ['a question with no words', held({}, { text: '' })],
  ])('refuses %s', (_, h) => {
    expect(parseHeld([h], ctx)).toEqual([]);
  });

  it('takes each idea once, and copes with junk', () => {
    expect(parseHeld([held(), held(), null, 3], ctx)).toHaveLength(1);
    expect(parseHeld(undefined, ctx)).toEqual([]);
  });

  it('keeps a sentence only while everything it cites is there', () => {
    const [h] = parseHeld(
      [
        held({
          signals: [
            {
              ref: 'a1',
              source: 'draft_answers',
              sourceRef: ANSWER,
              quote: 'q',
            },
          ],
          claims: [
            { section: 'problem', text: 'Said', signalRefs: ['a1'] },
            { section: 'problem', text: 'Made up', signalRefs: ['zz'] },
          ],
        }),
      ],
      ctx,
    );
    expect(h.claims.map((c) => c.text)).toEqual(['Said']);
    // The answer itself is sent again with the idea, so it isn't stored as a signal too.
    expect(h.signals).toEqual([]);
  });
});

describe('ideas an answer ended', () => {
  const stop = (over = {}) => ({
    candidateDraftId: D,
    questionId: Q,
    kind: 'not_a_problem',
    ...over,
  });

  it('needs an answer the run was sent, and a code for the same item', () => {
    expect(parseStopped([stop()], ctx)).toHaveLength(1);
    expect(parseStopped([stop({ questionId: D })], ctx)).toEqual([]);
    expect(parseStopped([stop({ kind: 'same_as' })], ctx)).toEqual([]);
    expect(parseStopped([stop({ kind: 'other' })], ctx)).toEqual([]);
  });

  it('reads back the reason it saved', () => {
    const s = {
      kind: 'same_as' as const,
      questionId: Q,
      opportunityCode: 'OPP-1',
    };
    expect(readStop(stopReason(s))).toEqual(s);
    expect(readStop('no claims')).toBeNull();
    expect(readStop(null)).toBeNull();
  });
});

describe('lessons and examples', () => {
  it('drops a lesson that is too long, empty or from nowhere', () => {
    expect(
      parseLessons(
        [
          { text: 'Say who.', from: 'answered', candidateDraftId: Q },
          { text: '', from: 'answered' },
          { text: 'x'.repeat(1000), from: 'answered' },
          { text: 'Say who.', from: 'nobody' },
        ],
        ctx.candidates,
      ),
    ).toEqual([
      { text: 'Say who.', from: 'answered', draftId: null, replaces: [] },
    ]);
  });

  const example = (title: string, edited = false) => ({
    title,
    summary: 's',
    prd: { problem: 'p'.repeat(5000) },
    edited: edited ? [{ section: 'problem', before: 'a', after: 'b' }] : [],
  });

  it('takes at most three different ones, untouched ones first, and none of a single one', () => {
    expect(pickExamples([example('Offline voice notes')])).toEqual([]);
    const got = pickExamples([
      example('Offline voice notes', true),
      example('Weekly supervisor report'),
      example('Weekly supervisor report'),
      example('Shorter setup'),
      example('Hindi captions'),
    ]);
    expect(got.map((x) => x.title)).toEqual([
      'Weekly supervisor report',
      'Shorter setup',
      'Hindi captions',
    ]);
    expect(got[0].prd.problem.length).toBeLessThan(5000);
  });
});

it('counts asked and stopped ideas on their own, once each, not as left out', () => {
  const reports = [
    { held: [{ draftId: 'a' }], stopped: [], dropped: [] },
    { held: [{ draftId: 'a' }, { draftId: 'b' }], stopped: [{ draftId: 'c' }] },
    null,
  ];
  expect(askedToday(reports)).toEqual({ asking: 2, stopped: 1 });
  expect(leftOutToday(reports)).toEqual([]);
});
