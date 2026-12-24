import { foundSince, type ResearchFinding } from '../interview/interview.rules';
import { endStep, startStep, trailOf } from '../interview/research-steps';
import { askedForSearch, webFacts } from '../interview/web-need.rules';

const facts = (named: unknown, words: string[] = []) =>
  webFacts({ named, words, criterionKeys: ['who', 'why'] });
const f = (fact: string, about = 'price', criterionKey = 'why') => ({
  fact,
  about,
  criterionKey,
});

describe('when the interview searches the web (12-23)', () => {
  it('searches nothing when no outside fact is named', () => {
    expect(facts([])).toEqual([]);
    expect(facts(undefined)).toEqual([]);
    expect(facts([{ fact: 'prices', about: 'price' }])).toEqual([]);
  });

  it('keeps a named outside fact, on a check that exists, two at most', () => {
    expect(
      facts([
        f('Prices of similar training apps.', 'price', 'made_up'),
        f('rules on recording calls in India', 'rule_or_standard'),
        f('what other apps do for offline use', 'other_product'),
      ]),
    ).toEqual([
      f('Prices of similar training apps', 'price', 'who'),
      f('rules on recording calls in India', 'rule_or_standard'),
    ]);
  });

  it('never searches for whether people using Ally need it', () => {
    expect(
      facts([
        f('whether our learners struggle with reports', 'other_product'),
        f("how many of Ally's users drop out", 'other_product'),
        f('do trainers have this problem', 'users_need'),
      ]),
    ).toEqual([]);
  });

  it('a person asking for a search is reason enough', () => {
    expect(
      askedForSearch([
        'Learners drop out. Search the web for badge standards.',
      ]),
    ).toBe('badge standards');
    expect(
      facts([], ['Can you look online for prices of other apps?']),
    ).toEqual([f('prices of other apps', 'asked', 'who')]);
    for (const w of [
      'No need to search the web.',
      'Learners search for their course online.',
      'Trainers give up and look online for help.',
      'The web app is slow.',
    ])
      expect(askedForSearch([w])).toBeNull();
  });

  it('says in the steps what was decided', () => {
    const at = new Date();
    const line = (tool: string, out: Record<string, unknown>) => ({
      ...startStep(tool, tool, at),
      ...endStep(tool, out, at),
    });
    const plan = [f('prices of similar apps')];
    expect(
      trailOf(
        [
          line('hub_plan_web_search', { ok: true, facts: [] }),
          line('hub_plan_web_search', { ok: true, facts: plan }),
          line('hub_record_web_results', {
            ok: true,
            recorded: 2,
            searchedFor: 'prices of similar apps',
          }),
        ],
        false,
      ).map((l) => [l.label, l.detail]),
    ).toEqual([
      ['No web search needed', null],
      ['Needs a web search', 'prices of similar apps'],
      ['Searched the web for prices of similar apps', '2 pages kept'],
    ]);
  });
});

describe('what research found since a question was asked', () => {
  const asked = new Date('2026-01-01T10:00:00Z');
  const card = {
    criterionKeys: ['clear_why'],
    ideaPieceId: 'p-1',
    createdAt: asked,
  };
  const finding = (over: Partial<ResearchFinding> = {}): ResearchFinding => ({
    id: 'r:0',
    criterionKey: 'clear_why',
    ideaPieceId: 'p-1',
    text: 'Half of new teams stop in week one.',
    sourceLabel: 'Usage',
    sourceRef: 'analytics:usage',
    outcome: 'partly',
    confidence: 0.7,
    at: '2026-01-01T10:00:20Z',
    ...over,
  });

  it('offers a likely finding, and the surest one first', () => {
    expect(foundSince(card, [finding()])?.text).toMatch(/^Half of new teams/);
    expect(
      foundSince(card, [
        finding(),
        finding({ text: 'Surer.', confidence: 0.9 }),
      ])?.text,
    ).toBe('Surer.');
  });

  it.each([
    ['a web page', { sourceRef: 'web:https://example.com' }],
    ['one from before the question', { at: '2026-01-01T09:59:00Z' }],
    ['a weak one', { confidence: 0.4 }],
    ['one on another check', { criterionKey: 'risks' }],
    ['a file path', { text: 'See src/app/list.service.ts for it.' }],
  ])('never offers %s', (_name, over) => {
    expect(foundSince(card, [finding(over)])).toBeNull();
  });
});
