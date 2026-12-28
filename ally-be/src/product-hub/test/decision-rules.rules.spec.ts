import {
  type CheckHome,
  checksByPiece,
  cleanChecks,
  sameChecks,
} from '../decision-rules/decision-rules.rules';
import {
  agentChecks,
  agentWrites,
  asAsked,
} from '../pieces/agent-written.rules';

const home = (
  pieceId: string,
  evidenceRule: CheckHome['evidenceRule'] = 'answer',
): CheckHome => ({
  pieceId,
  answeredBy: 'idea_owner',
  expertiseTagId: null,
  evidenceRule,
});
const homes = new Map<string, CheckHome>([
  ['clear_why', home('case')],
  ['outcome', home('case')],
  ['names_bet', home('strategy', 'source')],
]);
const c = (key: string | null, extra: object = {}) => ({
  key,
  label: key ?? 'A new check',
  check: 'It is true.',
  required: true,
  ...extra,
});

describe('How things get decided: the rules (12-23)', () => {
  it('keeps who answers and how a known check is met; a new check gets a key of its own', () => {
    const out = cleanChecks(
      [
        c('names_bet', { who: 'person', label: 'Reworded' }),
        c(null, { label: 'Outcome' }),
        c(null, { label: 'Outcome' }),
      ],
      homes,
      'Manual opportunities',
    );
    expect(out.map((x) => [x.key, x.who, x.evidenceRule])).toEqual([
      ['names_bet', 'person', 'source'],
      ['outcome_2', 'agent', 'answer'],
      ['outcome_3', 'agent', 'answer'],
    ]);
  });

  it('a notes check says nothing about who answers', () => {
    const [x] = cleanChecks(
      [c('outcome', { who: 'person' })],
      homes,
      'Agent opportunities',
    );
    expect(x.who).toBeNull();
  });

  it.each([
    [[c('outcome', { required: false })], /at least one required/],
    [[], /at least one required/],
    [[c('outcome'), c('outcome')], /twice/],
    [[c('made_up')], /isn't a check we know/],
    [[c(null, { label: ' ' })], /can't be empty/],
    [[c(null, { check: '' })], /can't be empty/],
  ])('refuses a list that could not work (%#)', (list, message) => {
    expect(() =>
      cleanChecks(list as never, homes, 'Agent opportunities'),
    ).toThrow(message);
  });

  it('leaves each check on its own piece, and puts new ones on the case', () => {
    const list = cleanChecks(
      [c('names_bet'), c('outcome'), c(null)],
      homes,
      'Manual opportunities',
    );
    const by = checksByPiece(list, homes, 'case');
    expect(by.get('strategy')!.map((x) => x.key)).toEqual(['names_bet']);
    expect(by.get('case')!.map((x) => x.key)).toEqual([
      'outcome',
      'a_new_check',
    ]);
  });

  it('puts everything on the case when none of its own is required, so the interview has a start', () => {
    const list = cleanChecks(
      [c('names_bet'), c('outcome', { required: false })],
      homes,
      'Manual opportunities',
    );
    const by = checksByPiece(list, homes, 'case');
    expect([...by.keys()]).toEqual(['case']);
    expect(by.get('case')).toHaveLength(2);
  });

  it('a set from before reads as the same when only "who" was never written down', () => {
    const [now] = cleanChecks(
      [c('clear_why', { who: 'person' })],
      homes,
      'Manual opportunities',
    );
    expect(sameChecks('opportunity_case', [{ ...now, who: null }], [now])).toBe(
      true,
    );
    expect(
      sameChecks(
        'opportunity_case',
        [{ ...now, who: null }],
        [{ ...now, who: 'agent' }],
      ),
    ).toBe(false);
  });
});

describe('Who answers drives the interview (12-23)', () => {
  it('follows the settings, not the three checks code used to name', () => {
    const set = [
      { key: 'clear_why', who: 'agent' as const },
      { key: 'outcome', who: 'person' as const },
    ];
    expect(agentChecks('opportunity_case', set, [])).toEqual(['clear_why']);
    expect(
      agentChecks('strategy_fit', [{ key: 'names_bet', who: 'person' }], []),
    ).toEqual([]);
  });

  it('the agent writes everything when the person is asked nothing', () => {
    const set = [{ key: 'clear_why', who: 'agent' as const }];
    expect(agentWrites(set)).toBe(true);
    expect(agentChecks('opportunity_case', set, [])).toEqual(['clear_why']);
  });

  it('a set from before keeps its meaning: with none of the three, every check is asked', () => {
    expect(agentWrites([{ key: 'outcome', who: null }])).toBe(false);
    expect(agentWrites([{ key: 'clear_why', who: null }])).toBe(true);
    expect(
      agentChecks('opportunity_case', [{ key: 'clear_why' }, { key: 'x' }], []),
    ).toEqual(['x']);
  });

  it("a check asked of the person is met by their answer, whoever's expertise it named", () => {
    const row = {
      who: 'person' as const,
      answeredBy: 'expertise',
      expertiseTagId: 't1',
      evidenceRule: 'source',
    };
    expect(asAsked(row)).toEqual({
      who: 'person',
      answeredBy: 'idea_owner',
      expertiseTagId: null,
      evidenceRule: 'answer',
    });
    expect(asAsked({ ...row, who: null })).toEqual({ ...row, who: null });
  });
});
