import type {
  RoleplayLabActivityEntry,
  RoleplayLabTranscriptLine,
} from '../../entity/roleplay-lab-run.entity';
import {
  behaviourAgreement,
  confidence,
  ingredientCodes,
  isGolden,
  judgeCalibration,
  matchesSituation,
  observerLabelsFor,
  recheckReason,
  relevance,
  sharedCaseProposals,
  situationFor,
  staffVerdict,
  tagsFor,
} from '../wisdom';

const line = (
  seq: number,
  t: number,
  speaker: 'player' | 'character',
  text: string,
): RoleplayLabTranscriptLine => ({ seq, t, speaker, text, interrupted: false });

const entry = (
  t: number,
  agent: string,
  kind: string,
  data: Record<string, unknown> = {},
): RoleplayLabActivityEntry => ({
  seq: Math.round(t * 10),
  t,
  agent,
  kind,
  text: '',
  data,
});

const transcript = [
  line(1, 0, 'character', 'Hello? Is this the helpline?'),
  line(2, 5, 'player', 'Yes. What made you call tonight?'),
  line(3, 8, 'character', 'I just... I lost my job.'),
  line(4, 15, 'player', 'You should update your CV.'),
  line(5, 18, 'character', 'Right. Yes.'),
];
const activity = [
  entry(0.1, 'mind', 'state', {
    trust: 0.2,
    shame: 0.7,
    stage: 'guarded',
    unlocked: [],
  }),
  entry(6, 'mind', 'appraisal', {
    landed: 'curious_open',
    trust: 0.3,
    shame: 0.65,
    stage: 'guarded',
  }),
  entry(6.5, 'observer', 'skill', { behaviour: 'MS-02.B1', kind: 'basic' }),
  entry(16, 'mind', 'appraisal', {
    landed: 'advice_too_soon',
    trust: 0.25,
    shame: 0.7,
    stage: 'guarded',
  }),
  entry(16.2, 'observer', 'skill', {
    behaviour: 'MS-06.U1',
    kind: 'unhelpful',
  }),
  entry(16.3, 'observer', 'skill', { behaviour: 'not-an-id' }),
];

describe('situations', () => {
  it('says what the counselor had just said and how it landed', () => {
    const s = situationFor(transcript, activity, 5, 'trust');
    expect(s).toEqual({
      before: 'You should update your CV.',
      landed: 'advice_too_soon',
      stage: 'guarded',
      feelings: { trust: 0.25, shame: 0.7 },
      gateFeeling: 'trust',
      behaviours: ['MS-06.U1'],
      turn: 2,
    });
  });

  it('gives the opening line the starting state', () => {
    const s = situationFor(transcript, activity, 1);
    expect(s?.before).toBeNull();
    expect(s?.feelings).toEqual({ trust: 0.2, shame: 0.7 });
    expect(s?.turn).toBe(0);
  });

  it('is null for a line that is not there', () => {
    expect(situationFor(transcript, activity, 99)).toBeNull();
  });

  it("reads the observer's labels for a counselor turn only", () => {
    expect(observerLabelsFor(transcript, activity, 2)).toEqual(['MS-02.B1']);
    expect(observerLabelsFor(transcript, activity, 3)).toBeNull();
  });

  it('matches a situation on feeling level, stage, landing and behaviour', () => {
    const s = situationFor(transcript, activity, 5)!;
    expect(matchesSituation(s, {})).toBe(true);
    expect(matchesSituation(s, { feeling: 'trust:low' })).toBe(true);
    expect(matchesSituation(s, { feeling: 'trust:high' })).toBe(false);
    expect(matchesSituation(s, { feeling: 'anger' })).toBe(false);
    expect(
      matchesSituation(s, { landed: 'advice_too_soon', behaviour: 'ms-06.u1' }),
    ).toBe(true);
    expect(matchesSituation(s, { stage: 'open' })).toBe(false);
    expect(matchesSituation(s, { text: 'cv' })).toBe(true);
    expect(matchesSituation(null, { stage: 'guarded' })).toBe(false);
  });
});

describe('golden lines and staff verdicts', () => {
  it('a line rated real and never not real is golden', () => {
    expect(isGolden({ real: 2, notReal: 0 })).toBe(true);
    expect(isGolden({ real: 3, notReal: 1 })).toBe(false);
    expect(isGolden({ real: 0, notReal: 0 })).toBe(false);
  });

  it('staff agree only when nobody disagrees', () => {
    expect(staffVerdict({ real: 1, notReal: 0 })).toBe('real');
    expect(staffVerdict({ real: 0, notReal: 2 })).toBe('not_real');
    expect(staffVerdict({ real: 1, notReal: 1 })).toBeNull();
  });
});

describe('agreement', () => {
  it('counts each staff labelling against the observer, per behaviour', () => {
    const result = behaviourAgreement(
      [
        { staff: ['MS-02.B1'], observer: ['MS-02.B1'] },
        { staff: ['MS-02.B1'], observer: [] },
        { staff: [], observer: ['MS-06.U1'] },
        { staff: [], observer: [] },
      ],
      2,
    );
    expect(result.turns).toBe(4);
    const b1 = result.behaviours['MS-02.B1'];
    expect(b1).toMatchObject({
      both: 1,
      staffOnly: 1,
      otherOnly: 0,
      neither: 2,
    });
    expect(b1.agreement).toBe(0.75);
    expect(b1.recall).toBe(0.5);
    expect(b1.precision).toBe(1);
    expect(b1.kappa).toBe(0.5);
    expect(b1.tooFew).toBe(false);
    expect(result.behaviours['MS-06.U1'].tooFew).toBe(true);
  });

  it('a judge is uncalibrated until enough lines are compared', () => {
    const pairs = [
      { staff: 'not_real' as const, judge: 'not_real' as const },
      { staff: 'real' as const, judge: 'real' as const },
    ];
    expect(judgeCalibration(pairs, 30).status).toBe('uncalibrated');
    const many = judgeCalibration(Array(30).fill(pairs[0]), 30);
    expect(many.status).toBe('calibrated');
    expect(many.catchesNotReal).toBe(1);
  });
});

describe('the ledger', () => {
  const now = new Date('2026-12-14T00:00:00Z');
  const days = (n: number) => new Date(now.getTime() - n * 86_400_000);

  it('confidence grows with support and falls with counter-evidence', () => {
    expect(confidence([])).toBeNull();
    expect(confidence([{ supports: true, observedAt: now }])).toBe(0.67);
    expect(
      confidence([
        { supports: true, observedAt: now },
        { supports: false, observedAt: now },
      ]),
    ).toBe(0.5);
  });

  it('flags a lesson whose evidence is missing, old or contradicted', () => {
    expect(recheckReason([], now)).toBe('no evidence recorded');
    expect(
      recheckReason([{ supports: true, observedAt: days(10) }], now),
    ).toBeNull();
    expect(
      recheckReason([{ supports: true, observedAt: days(120) }], now),
    ).toMatch(/120 days old/);
    expect(
      recheckReason(
        [
          { supports: true, observedAt: days(1) },
          { supports: false, observedAt: days(1) },
        ],
        now,
      ),
    ).toMatch(/contradicted/);
  });

  it('tags an entry with the codes it names and what it was given', () => {
    const tags = tagsFor(
      'Open the first secret sooner in LAB-002 (ING-005, MS-06)',
      {
        feelings: ['Trust'],
        failureKinds: ['stayed_closed', 'nonsense'],
      },
    );
    expect(tags).toEqual({
      roleplays: ['LAB-002'],
      ingredients: ['ING-005'],
      skills: ['MS-06'],
      feelings: ['trust'],
      failureKinds: ['stayed_closed'],
    });
  });

  it('ranks entries by how much of the situation they match', () => {
    const tags = tagsFor('ING-005 MS-06', { feelings: ['trust'] });
    expect(relevance(tags, 'secrets open', {})).toBe(1);
    expect(
      relevance(tags, 'secrets open', {
        ingredient: 'ING-005',
        skill: 'MS-06.U1',
      }),
    ).toBe(4);
    expect(relevance(tags, 'secrets open', { ingredient: 'ING-009' })).toBe(0);
    expect(relevance(tags, 'secrets open', { text: 'when secrets open' })).toBe(
      2,
    );
  });
});

describe('recurring failures propose shared cases', () => {
  const f = (
    ref: string,
    kind: string,
    code: string,
    ingredients: string[],
  ) => ({
    ref,
    kind: kind as never,
    roleplayCode: code,
    ingredients,
  });

  it('needs 3 failures of a kind across 2 roleplays sharing an ingredient', () => {
    const proposals = sharedCaseProposals(
      [
        f('FAIL-1', 'too_polished', 'LAB-001', ['ING-004', 'ING-026']),
        f('FAIL-2', 'too_polished', 'LAB-002', ['ING-004', 'ING-026']),
        f('FAIL-3', 'too_polished', 'LAB-002', ['ING-004']),
        f('FAIL-4', 'repetitive', 'LAB-001', ['ING-004']),
        f('FAIL-5', 'not_a_failure', 'LAB-003', ['ING-004']),
      ],
      new Map([
        ['ING-004', 3],
        ['ING-026', 10],
      ]),
    );
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      ingredient: 'ING-004',
      kind: 'too_polished',
      failures: 3,
      roleplays: ['LAB-001', 'LAB-002'],
      suggestedId: 'ING-004-S-too_polished',
    });
  });

  it('does not propose from one roleplay alone', () => {
    expect(
      sharedCaseProposals([
        f('FAIL-1', 'repetitive', 'LAB-001', ['ING-004']),
        f('FAIL-2', 'repetitive', 'LAB-001', ['ING-004']),
        f('FAIL-3', 'repetitive', 'LAB-001', ['ING-004']),
      ]),
    ).toEqual([]);
  });

  it('reads ingredient codes from pins', () => {
    expect(
      ingredientCodes(['ING-005@1.0.0', 'ING-005@1.1.0', 'ING-026', 'x']),
    ).toEqual(['ING-005', 'ING-026']);
  });
});
