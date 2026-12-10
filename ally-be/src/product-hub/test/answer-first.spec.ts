import {
  ANSWER_FIRST,
  batchRefusal,
  belowSettleBar,
  checksRail,
  chipForEvidence,
  cleanOptions,
  interviewMetrics,
  linkedAnswers,
  OUTSIDE_BETS_OPTION,
  settlePlan,
  shapeCard,
  systemOptions,
  type RailPiece,
} from '../interview/answer-first.rules';
import type { ResearchFinding } from '../interview/interview.rules';

/** Chunk 10q's pure rules: settle first, propose answers, ask once, ask in rounds, measure. */
describe('answer first, ask least (chunk 10q rules)', () => {
  const f = (
    key: string,
    confidence: number | undefined,
    outcome: 'answered' | 'partly' = 'partly',
  ): ResearchFinding => ({
    id: `r:${key}:${confidence}`,
    criterionKey: key,
    text: `About ${key}.`,
    sourceLabel: 'Usage',
    sourceRef: 'analytics:usage',
    outcome,
    ...(confidence === undefined ? {} : { confidence }),
  });
  const c = (key: string, verdict = 'missing', evidenceRule = 'answer') => ({
    key,
    required: true,
    evidenceRule,
    verdict,
  });

  describe('the settle plan and its threshold', () => {
    it('settles met checks, holds held ones, confirms what a source or a twin proposes, asks the rest', () => {
      const plan = settlePlan({
        criteria: [
          c('a', 'met'),
          c('b'),
          c('c'),
          c('d'),
          c('e'),
          { ...c('f'), required: false },
        ],
        research: [f('c', 0.7), f('d', 0.4)],
        held: ['b'],
        linked: [{ key: 'e', from: 'Goal', answer: 'Bet 2', questionId: 'q' }],
      });
      expect(plan.map((s) => [s.key, s.decision])).toEqual([
        ['a', 'settled'],
        ['b', 'held'],
        ['c', 'confirm'],
        ['d', 'ask'],
        ['e', 'confirm'],
      ]);
      expect(plan[2]).toMatchObject({
        statement: 'About c.',
        source: 'Analytics',
        confidence: 0.7,
      });
      expect(plan[4]).toMatchObject({
        statement: 'Bet 2',
        source: 'Your answer',
      });
    });

    it('reads a finding from before 10q (no confidence) at the legacy level', () => {
      const plan = settlePlan({
        criteria: [c('a')],
        research: [f('a', undefined, 'answered')],
        held: [],
        linked: [],
      });
      expect(plan[0]).toMatchObject({
        decision: 'confirm',
        confidence: ANSWER_FIRST.LEGACY_CONFIDENCE,
      });
    });

    it('holds a met verdict resting only on research below the settle bar', () => {
      const research = [f('src', 0.7, 'answered'), f('two', 0.95, 'answered')];
      const met = (criterion: string, source: string) => ({
        criterion,
        verdict: 'met',
        evidence: [{ source }],
      });
      expect(
        belowSettleBar({
          verdicts: [
            met('src', 'research:r:src:0.7'),
            met('two', 'research:r:two:0.95'),
            met('ans', 'research:r:src:0.7'),
            met('mixed', 'answer:q1'),
          ],
          rules: {
            src: 'source',
            two: 'two_sources',
            ans: 'answer',
            mixed: 'source',
          },
          research,
        }),
      ).toEqual(['src']);
    });
  });

  describe('linked checks', () => {
    it("confirms a twin from its primary's latest answer, on the primary's piece only", () => {
      const pieces: Record<string, string> = {
        pc: 'opportunity_case',
        ps: 'strategy_fit',
      };
      const out = linkedAnswers({
        pieceKey: 'prd',
        keys: ['success_measure', 'non_goals', 'user_story'],
        questions: [
          {
            id: 'q1',
            criterionKeys: ['success_signal'],
            status: 'answered',
            answer: 'Old',
            ideaPieceId: 'pc',
          },
          {
            id: 'q2',
            criterionKeys: ['success_signal'],
            status: 'answered',
            answer: 'Under a minute to find a prompt',
            ideaPieceId: 'pc',
          },
          {
            id: 'q3',
            criterionKeys: ['scope_boundary'],
            status: 'skipped',
            answer: null,
            ideaPieceId: 'pc',
          },
        ],
        pieceKeyOf: (id) => (id ? (pieces[id] ?? null) : null),
        labelOf: (k) => k.replace('_', ' '),
      });
      expect(out).toEqual([
        {
          key: 'success_measure',
          from: 'success signal',
          answer: 'Under a minute to find a prompt',
          questionId: 'q2',
        },
      ]);
    });

    it('folds a twin into its primary on the rail, "also …", and counts each check once', () => {
      const piece = (
        id: string,
        key: string,
        name: string,
        criteria: RailPiece['criteria'],
        needed: boolean | null = true,
      ): RailPiece => ({ id, key, name, state: 'open', needed, criteria });
      const crit = (key: string, verdict: 'met' | 'missing' = 'missing') => ({
        key,
        label: key,
        required: true,
        verdict,
        evidence:
          verdict === 'met'
            ? [
                {
                  grade: 'met',
                  quote: 'q',
                  kind: 'source',
                  sourceLabel: "The idea, in its owner's words",
                  counts: true,
                  withdrawn: null,
                },
              ]
            : [],
      });
      const rail = checksRail({
        pieces: [
          piece('pc', 'opportunity_case', 'Opportunity', [
            crit('who_it_affects', 'met'),
            crit('strategic_fit'),
            crit('success_signal'),
          ]),
          piece('ps', 'strategy_fit', 'Strategy fit', [
            crit('names_bet'),
            crit('wont_do_check'),
          ]),
          piece('pp', 'prd', 'PRD', [crit('user_story')], false),
        ],
        waiting: [
          {
            criterionKeys: ['success_signal'],
            ideaPieceId: 'pc',
            format: 'confirm',
          },
          {
            criterionKeys: ['wont_do_check'],
            ideaPieceId: 'ps',
            format: 'pick_one',
          },
        ],
      });
      expect(rail.rows.map((r) => [r.key, r.status, r.also])).toEqual([
        ['who_it_affects', 'settled', null],
        ['strategic_fit', 'open', 'also Strategy fit'],
        ['success_signal', 'confirm', null],
        ['wont_do_check', 'needs_you', null],
      ]);
      expect(rail.rows[0].chips).toEqual(['Your idea']);
      expect(rail).toMatchObject({
        settled: 1,
        total: 4,
        toConfirm: 1,
        needYou: 1,
      });
    });
  });

  describe('options on every card', () => {
    const IDEA = 'Counsellors on the crisis line lose time finding prompts';

    it('keeps distinct labels, at most five, exactly one recommended with a reason and a source', () => {
      const opts = cleanOptions(
        [
          { label: 'Admins' },
          { label: 'Counsellors on the crisis line' },
          { label: 'admins' },
          { label: '' },
          { label: 'Three' },
          { label: 'Four' },
          { label: 'Five' },
          { label: 'Six' },
        ],
        IDEA,
      );
      expect(opts.map((o) => o.label)).toEqual([
        'Admins',
        'Counsellors on the crisis line',
        'Three',
        'Four',
        'Five',
      ]);
      expect(opts.filter((o) => o.recommended)).toEqual([
        {
          label: 'Counsellors on the crisis line',
          recommended: true,
          reason: 'Closest to your own words.',
          sources: ['Your idea'],
        },
      ]);
    });

    it("keeps the drafter's one pick and drops a second", () => {
      const opts = cleanOptions(
        [
          { label: 'A', recommended: true, reason: 'Because.' },
          { label: 'B', recommended: true, reason: 'Also.' },
        ],
        IDEA,
      );
      expect(opts).toEqual([
        {
          label: 'A',
          recommended: true,
          reason: 'Because.',
          sources: ['Your idea'],
        },
        { label: 'B' },
      ]);
    });

    it('lists the bets for a goal check, plus "outside the bets", one pick', () => {
      const out = systemOptions(
        'names_bet',
        {
          roles: [],
          orgTypes: [],
          bets: [
            { text: 'Grow in Africa', decided: false },
            { text: 'Make prompt authoring fast', decided: true },
          ],
        },
        'Finding a prompt in the Skills Store is slow',
      );
      expect(out.multi).toBe(false);
      expect(out.options.map((o) => o.label)).toEqual([
        'Make prompt authoring fast',
        'Grow in Africa',
        OUTSIDE_BETS_OPTION,
      ]);
      expect(out.options[0].recommended).toBe(true);
      expect(
        systemOptions('pain_or_gain', { roles: [], orgTypes: [], bets: [] }, '')
          .options,
      ).toEqual([]);
    });

    it('shapes a confirm card from the plan, refuses a bare question, keeps a reasoned open one', () => {
      const plan = [
        {
          key: 'a',
          decision: 'confirm' as const,
          reason: 'r',
          confidence: 0.7,
          statement: 'Under a minute.',
          source: 'Analytics',
        },
      ];
      const base = {
        plan,
        catalog: { roles: [], orgTypes: [], bets: [] },
        ideaWords: '',
      };
      const confirm = shapeCard({
        ...base,
        raw: {},
        checked: {
          criterionKeys: ['a'],
          confirms: true,
          format: 'yes_no',
          researchNote: null,
        },
      });
      expect(confirm).toEqual({
        ok: true,
        card: {
          format: 'confirm',
          options: [],
          multi: false,
          noOptionsReason: null,
          researchNote: 'Under a minute.',
          sources: ['Analytics'],
        },
      });
      const bare = shapeCard({
        ...base,
        raw: {},
        checked: { criterionKeys: ['b'], format: 'open', researchNote: null },
      });
      expect(bare).toMatchObject({ ok: false, refused: 'needs_options' });
      const open = shapeCard({
        ...base,
        raw: { noOptionsReason: 'Only you were there.' },
        checked: { criterionKeys: ['b'], format: 'open', researchNote: null },
      });
      expect(open).toMatchObject({
        ok: true,
        card: { format: 'open', noOptionsReason: 'Only you were there.' },
      });
      const plan2 = shapeCard({
        ...base,
        raw: {},
        checked: {
          criterionKeys: ['b'],
          format: 'evidence_plan',
          researchNote: null,
        },
      });
      expect(plan2).toMatchObject({
        ok: true,
        card: { format: 'evidence_plan' },
      });
    });
  });

  describe('rounds', () => {
    const q = (runId: string, format: string, key: string) => ({
      runId,
      ideaPieceId: 'p',
      format,
      criterionKeys: [key],
    });
    const ask = (
      waiting: ReturnType<typeof q>[],
      confirms = false,
      key = 'z',
    ) =>
      batchRefusal({
        waiting,
        runId: 'r1',
        ideaPieceId: 'p',
        confirms,
        criterionKeys: [key],
      });

    it('holds three questions and three confirms from one run, one card per check', () => {
      const three = [
        q('r1', 'pick_one', 'a'),
        q('r1', 'pick_one', 'b'),
        q('r1', 'open', 'c'),
      ];
      expect(ask([])).toBeNull();
      expect(ask(three.slice(0, 2))).toBeNull();
      expect(ask(three)).toBe('batch_full');
      expect(ask(three, true)).toBeNull();
      expect(
        ask(
          [...three, ...['d', 'e', 'f'].map((k) => q('r1', 'confirm', k))],
          true,
        ),
      ).toBe('batch_full');
      expect(ask([q('r1', 'pick_one', 'a')], false, 'a')).toBe('check_waiting');
      // A new run never adds to an earlier run's round: it waits for the answers.
      expect(ask([q('r0', 'pick_one', 'a')])).toBe('question_waiting');
    });
  });

  describe('the measure', () => {
    it('counts asked cards, one-tap answers, research settles and time', () => {
      const m = interviewMetrics({
        questions: [
          {
            status: 'answered',
            format: 'pick_one',
            options: [1, 2],
            answerVia: 'option',
            answerMs: 3000,
          },
          {
            status: 'answered',
            format: 'confirm',
            answerVia: 'confirm',
            answerMs: 1000,
          },
          {
            status: 'answered',
            format: 'open',
            answerVia: 'own_words',
            answerMs: 60_000,
          },
          { status: 'asked', format: 'pick_several', options: [1, 2] },
          { status: 'withdrawn', format: 'open' },
        ],
        rail: [
          { status: 'settled', chips: ['Analytics'] },
          { status: 'settled', chips: ['Your idea'] },
          { status: 'open', chips: [] },
        ] as never,
      });
      expect(m).toEqual({
        questionsAsked: 4,
        answered: 3,
        oneTap: 2,
        oneTapShare: 2 / 3,
        withOptionsShare: 3 / 4,
        settledByResearch: 1,
        answeringMs: 64_000,
      });
    });

    it('names evidence by where it came from', () => {
      expect(
        chipForEvidence({ kind: 'answer', sourceLabel: "Owner's answer" }),
      ).toBe('Your answer');
      expect(
        chipForEvidence({
          kind: 'source',
          sourceRef: 'strategy_element:x',
          sourceLabel: 'Strategy · Bets',
        }),
      ).toBe('Strategy page');
      expect(
        chipForEvidence({
          kind: 'source',
          sourceRef: 'bugs:12',
          sourceLabel: 'Bug',
        }),
      ).toBe('Bug reports');
    });
  });
});
