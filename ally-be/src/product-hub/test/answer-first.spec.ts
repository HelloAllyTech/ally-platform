import {
  ANSWER_FIRST,
  batchRefusal,
  belowSettleBar,
  checksRail,
  chipForEvidence,
  cleanOptions,
  impliedByWords,
  TOOK_FROM_YOU,
  dropStrategyForOutside,
  interviewMetrics,
  linkedAnswers,
  OUTSIDE_BETS_OPTION,
  settlePlan,
  shapeCard,
  systemOptions,
  type RailPiece,
} from '../interview/answer-first.rules';
import type { ResearchFinding } from '../interview/interview.rules';
import {
  awaitingGrade,
  cleanFindings,
  sourceHits,
} from '../interview/interview.rules';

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

    it("turns what the person's earlier words imply into a confirm card, never a question", () => {
      const implied = impliedByWords([
        {
          key: 'outcome',
          verdict: 'partly_met',
          evidence: [
            {
              kind: 'answer',
              grade: 'partly_met',
              quote:
                'all skills related to product hub are visible from product hub',
              sourceLabel: 'Your words, 10 Dec: the idea "Skills"',
              withdrawn: null,
            },
          ],
        },
        // A colleague's answer is theirs, not the person's words.
        {
          key: 'scope_boundary',
          verdict: 'partly_met',
          evidence: [
            {
              kind: 'answer',
              grade: 'partly_met',
              quote: 'Only admins',
              sourceLabel: 'Asha\'s answer to "Who?"',
              withdrawn: null,
            },
          ],
        },
      ]);
      expect(implied).toEqual([
        {
          key: 'outcome',
          quote:
            'all skills related to product hub are visible from product hub',
          source: 'Your words, 10 Dec',
        },
      ]);
      const plan = settlePlan({
        criteria: [
          c('outcome', 'partly_met'),
          c('scope_boundary', 'partly_met'),
        ],
        // Research proposes something else: the person's words win.
        research: [f('outcome', 0.9)],
        held: [],
        linked: [],
        implied,
      });
      expect(plan[0]).toMatchObject({
        decision: 'confirm',
        source: 'Your words, 10 Dec',
        statement: `${TOOK_FROM_YOU} "all skills related to product hub are visible from product hub"`,
      });
      expect(plan[1].decision).toBe('ask');
    });

    it('never confirms a check twice: a yes that did not meet it becomes a question', () => {
      const plan = settlePlan({
        criteria: [c('acceptance_criteria', 'partly_met')],
        research: [f('acceptance_criteria', 0.9)],
        held: [],
        linked: [],
        implied: [
          {
            key: 'acceptance_criteria',
            quote: 'views in each tab',
            source: 'Your words, 10 Dec',
          },
        ],
        confirmedOnce: ['acceptance_criteria'],
      });
      expect(plan[0]).toMatchObject({
        key: 'acceptance_criteria',
        decision: 'ask',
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

    it('holds a met verdict resting only on research below the settle bar, whatever the rule', () => {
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
        // (mixed: an answer alone; code's own rule keeps a source check short of met.)
      ).toEqual(['src', 'ans']);
    });

    it("names_bet never settles on a researcher's own sentence claiming a bet", () => {
      // 12-10 e2e: "Outside the current bets" plus a 0.7 Strategy-page finding that said the
      // idea "supports the bet …" settled names_bet. Researcher prose isn't a source.
      const research = [f('names_bet', 0.7)];
      const verdict = (source: string) => ({
        criterion: 'names_bet',
        verdict: 'met',
        evidence: [{ source: 'answer:q1' }, { source }],
      });
      const rules = { names_bet: 'answer_and_source' };
      expect(
        belowSettleBar({
          verdicts: [verdict('research:r:names_bet:0.7')],
          rules,
          research,
        }),
      ).toEqual(['names_bet']);
      // The strategy's own statement is a source.
      expect(
        belowSettleBar({
          verdicts: [verdict('strategy:el-1')],
          rules,
          research,
        }),
      ).toEqual([]);
    });

    it('"Outside the current bets" is never borne out by a bet statement: the product owner decides', () => {
      const verdicts = [
        {
          criterion: 'names_bet',
          evidence: [
            { source: 'answer:q1', quote: 'Outside the current bets' },
            {
              source: 'strategy:el-1',
              quote: 'We commit to guided first-week support.',
            },
          ],
        },
        {
          criterion: 'other',
          evidence: [
            { source: 'answer:q2', quote: 'Guided first week' },
            {
              source: 'strategy:el-1',
              quote: 'We commit to guided first-week support.',
            },
          ],
        },
      ];
      expect(dropStrategyForOutside(verdicts)).toEqual(['names_bet']);
      expect(verdicts[0].evidence.map((e) => e.source)).toEqual(['answer:q1']);
      expect(verdicts[1].evidence).toHaveLength(2);
    });

    it('gives a source-only check no card: a yes cannot meet it', () => {
      const plan = settlePlan({
        criteria: [c('wont_do_check', 'partly_met', 'source')],
        research: [f('wont_do_check', 0.7)],
        held: [],
        linked: [],
      });
      expect(plan[0]).toMatchObject({ decision: 'source', confidence: null });
      expect(plan[0].statement).toBeUndefined();
    });

    it('lets research a checkable source backs settle an answer check with no card', () => {
      const research = [f('who', 0.85, 'answered')];
      expect(
        belowSettleBar({
          verdicts: [
            {
              criterion: 'who',
              verdict: 'met',
              evidence: [{ source: 'research:r:who:0.85' }],
            },
          ],
          rules: { who: 'answer' },
          research,
        }),
      ).toEqual([]);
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
      // A primary met while its twin is not (12-11: scope settled, the PRD's non-goals not) is
      // not settled: it shows the twin's state, its waiting card included.
      const split = checksRail({
        pieces: [
          piece('pc', 'opportunity_case', 'Opportunity', [
            crit('scope_boundary', 'met'),
          ]),
          piece('pp', 'prd', 'PRD', [
            crit('non_goals'),
            crit('user_story', 'met'),
          ]),
        ],
        waiting: [],
      });
      expect(split.rows.map((r) => [r.key, r.status])).toEqual([
        ['scope_boundary', 'open'],
        ['user_story', 'settled'],
      ]);
      expect(split).toMatchObject({ settled: 1, total: 2 });
      const asked = checksRail({
        pieces: [
          piece('pc', 'opportunity_case', 'Opportunity', [
            crit('scope_boundary', 'met'),
          ]),
          piece('pp', 'prd', 'PRD', [crit('non_goals')]),
        ],
        waiting: [
          { criterionKeys: ['non_goals'], ideaPieceId: 'pp', format: 'open' },
        ],
      });
      expect(asked.rows[0].status).toBe('needs_you');
      const both = checksRail({
        pieces: [
          piece('pc', 'opportunity_case', 'Opportunity', [
            crit('scope_boundary', 'met'),
          ]),
          piece('pp', 'prd', 'PRD', [crit('non_goals', 'met')]),
        ],
        waiting: [],
      });
      expect(both.rows[0].status).toBe('settled');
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
          // It shares no word with the idea, so it can't claim to come from it (12-23).
          sources: [],
        },
        { label: 'B' },
      ]);
    });

    it('drops "Your idea" from an option the person never wrote (12-23)', () => {
      const [first] = cleanOptions(
        [
          {
            label: 'Contextual sub-views for counsellors in admin tabs',
            recommended: true,
            reason: 'Fits.',
            sources: ['Your idea', 'Roadmap search'],
          },
          { label: 'Redesign' },
        ],
        IDEA,
      );
      expect(first.recommended).toBe(true);
      expect(first.sources).toEqual(['Roadmap search']);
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
        'Prompt authoring in the Skills Store is slow',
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

    // The 12-10 e2e proposed roleplay goals for the owner's Skills Store idea.
    const LOCAL_BETS = [
      {
        text: 'We commit to offering guided first-week support for enterprise trials.',
        decided: true,
      },
      {
        text: 'We will pause expanding voice language coverage and focus engineering effort on stabilising a small set of core languages and their TTS reliability until core experience is stable.',
        decided: false,
      },
      {
        text: "This quarter we will prioritise actor realism (dialog behaviour) over broad TTS feature expansion, focusing product effort on reducing actor 'breaks character' failures.",
        decided: false,
      },
    ];
    const SKILLS_IDEA =
      'Its too complex to read skills from skill store. I need go to prompts and then search for the exact prompt, ask someone if this is the correct one and all. Would be great if we have views in each tabs for skills related to that component. For example all skills related to product hub are visible from product hub and the ones with access could edit those.';

    it('recommends "Outside the current bets", with the reason, when no bet clearly fits', () => {
      const catalog = { roles: [], orgTypes: [], bets: LOCAL_BETS };
      const out = systemOptions('strategic_fit', catalog, SKILLS_IDEA);
      const pick = out.options.filter((o) => o.recommended);
      expect(pick).toHaveLength(1);
      expect(pick[0].label).toBe(OUTSIDE_BETS_OPTION);
      expect(pick[0].reason).toMatch(
        /No current bet is about what this idea changes/,
      );
      // A bet that clearly fits is still recommended.
      const actor = systemOptions(
        'strategic_fit',
        catalog,
        'Roleplay actors break character too often; the dialog behaviour drifts.',
      );
      expect(actor.options.find((o) => o.recommended)?.label).toMatch(
        /actor realism/,
      );
    });

    it('gives a confirm card up to 3 quick fixes from the same option set, none recommended', () => {
      const confirmOn = (key: string, options?: unknown) =>
        shapeCard({
          raw: { confirms: true, ...(options ? { options } : {}) },
          checked: {
            criterionKeys: [key],
            confirms: true,
            format: 'confirm',
            researchNote: 'Platform admins.',
          },
          plan: [],
          catalog: {
            roles: [
              'Platform admin',
              'Admin',
              'Trainer',
              'Learner',
              'Counsellor',
            ],
            orgTypes: [],
            bets: [],
          },
          ideaWords: 'Admins search the Skills Store for prompts',
        });
      const drafted = confirmOn('success_signal', [
        { label: 'Target: under 2 min', recommended: true, reason: 'x' },
        { label: 'Count "asked someone" instead' },
        { label: 'Measure per product area' },
        { label: 'A fourth' },
      ]);
      expect(drafted.ok && drafted.card.format).toBe('confirm');
      expect(drafted.ok && drafted.card.options).toEqual([
        { label: 'Target: under 2 min' },
        { label: 'Count "asked someone" instead' },
        { label: 'Measure per product area' },
      ]);
      // No drafted options: the system's list for the check, minus what the statement says.
      const sys = confirmOn('who_it_affects');
      const labels = sys.ok ? sys.card.options.map((o) => o.label) : [];
      expect(labels).toHaveLength(3);
      expect(labels).not.toContain('Platform admin');
      expect(sys.ok && sys.card.options.some((o) => o.recommended)).toBe(false);
    });

    it('refuses a drafter\'s own "I took this from what you said": only the plan quotes the person', () => {
      const note = `${TOOK_FROM_YOU} "Outside the current bets"`;
      const card = (plan: Parameters<typeof shapeCard>[0]['plan']) =>
        shapeCard({
          raw: { confirms: true, researchNote: note },
          checked: {
            criterionKeys: ['who_it_affects'],
            confirms: true,
            format: 'confirm',
            researchNote: note,
          },
          plan,
          catalog: { roles: [], orgTypes: [], bets: [] },
          ideaWords: SKILLS_IDEA,
        });
      expect(card([])).toEqual({ ok: false, refused: 'confirm_needs_finding' });
      const planned = card([
        {
          key: 'who_it_affects',
          decision: 'confirm',
          reason: 'implied by your earlier words',
          confidence: null,
          statement: note,
          source: 'Your words, 10 Dec',
        },
      ]);
      expect(planned.ok && planned.card.sources).toEqual([
        'Your words, 10 Dec',
      ]);
    });

    it('never confirms a bet that does not fit: the card lists the bets instead', () => {
      const shaped = shapeCard({
        raw: {
          confirms: true,
          researchNote:
            "Efficiency in prompt management supports 'Roleplay Actor Realism'.",
        },
        checked: {
          criterionKeys: ['strategic_fit'],
          confirms: true,
          format: 'confirm',
          researchNote:
            "Efficiency in prompt management supports 'Roleplay Actor Realism'.",
        },
        plan: [],
        catalog: { roles: [], orgTypes: [], bets: LOCAL_BETS },
        ideaWords: SKILLS_IDEA,
      });
      expect(shaped.ok && shaped.card.format).toBe('pick_one');
      expect(
        shaped.ok && shaped.card.options.find((o) => o.recommended)?.label,
      ).toBe(OUTSIDE_BETS_OPTION);
    });

    it('never asks the same bets card twice: after "Outside", it offers the goals', () => {
      // 12-10 e2e: rounds 3 and 4 asked the identical strategic_fit card.
      const shaped = shapeCard({
        raw: { text: 'Which goal does it serve?' },
        checked: {
          criterionKeys: ['strategic_fit'],
          format: 'pick_one',
          researchNote: null,
        },
        plan: [],
        catalog: {
          roles: [],
          orgTypes: [],
          bets: LOCAL_BETS,
          goals: ['Engagement & Usability', 'Reliability & Trust'],
        },
        ideaWords: SKILLS_IDEA,
        outsideChosen: true,
      });
      const labels = shaped.ok ? shaped.card.options.map((o) => o.label) : [];
      expect(labels).toEqual(
        expect.arrayContaining([
          'Engagement & Usability',
          'Reliability & Trust',
        ]),
      );
      expect(labels).not.toContain(OUTSIDE_BETS_OPTION);
      expect(
        shaped.ok && shaped.card.options.filter((o) => o.recommended),
      ).toHaveLength(1);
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

  describe('answered checks wait for a grade', () => {
    const answered = (key: string, at: string, piece = 'p1') => ({
      id: key,
      criterionKeys: [key],
      text: `About ${key}?`,
      status: 'answered' as const,
      answer: 'Yes',
      createdAt: new Date('2026-12-10T09:00:00Z'),
      answeredAt: new Date(at),
      ideaPieceId: piece,
    });
    const qs = [
      answered('pain', '2026-12-10T09:05:00Z'),
      answered('why', '2026-12-10T09:20:00Z'),
      answered('other', '2026-12-10T09:20:00Z', 'p2'),
    ];
    const gaps = ['pain', 'why', 'other', 'never_asked'];

    it('holds a check answered after the last grade, not one graded since', () => {
      expect(
        awaitingGrade(qs, gaps, new Date('2026-12-10T09:10:00Z'), 'p1'),
      ).toEqual(['why']);
    });

    it('holds every answered check while the piece was never graded', () => {
      expect(awaitingGrade(qs, gaps, null, 'p1')).toEqual(['pain', 'why']);
    });

    it('holds nothing when the store keeps no grade marks', () => {
      expect(awaitingGrade(qs, gaps, undefined, 'p1')).toEqual([]);
    });
  });

  // The 12-10 e2e: research never settled a check. Catalog and code-knowledge hits were stored
  // blank (their words sit under `people` and `detail`), so no finding was ever backed and every
  // confidence was capped at 0.7.
  describe('research backed by what a lookup returned', () => {
    const lookup = {
      roles: [
        { name: 'Platform admin', people: 'Ally staff who run the platform' },
        { name: 'Admin', people: "An organisation's administrators" },
      ],
      catalog: [
        {
          kind: 'capability',
          repo: 'ally-be',
          name: 'Skills Store',
          detail:
            'Prompt registry. Platform admins edit every prompt; admins edit their own skills.',
        },
      ],
    };
    const finding = (text: string, sourceLabel: string, confidence = 0.9) => ({
      criterionKey: 'who_it_affects',
      text,
      sourceLabel,
      outcome: 'answered',
      confidence,
    });

    it('reads a hit from its own fields when it has no text field', () => {
      const seen = sourceHits(lookup);
      expect(seen.find((h) => h.source === 'Admin')?.text).toBe(
        "An organisation's administrators",
      );
      expect(seen.find((h) => h.source === 'Skills Store')?.text).toMatch(
        /Prompt registry/,
      );
    });

    it('backs a finding the cited source states, plurals included, and keeps its confidence', () => {
      const { kept } = cleanFindings(
        'r',
        0,
        [
          finding(
            'Platform admins edit every prompt in the Skills Store.',
            'Skills Store',
          ),
        ],
        ['who_it_affects'],
        sourceHits(lookup),
      );
      expect(kept[0]).toMatchObject({ outcome: 'answered', confidence: 0.9 });
    });

    it('caps a finding its source does not state at 0.7: plausible, so a confirm card', () => {
      const { kept } = cleanFindings(
        'r',
        0,
        [
          finding(
            'Counsellors lose time hunting for the right roleplay prompt each week.',
            'Skills Store',
          ),
        ],
        ['who_it_affects'],
        sourceHits(lookup),
      );
      expect(kept[0]).toMatchObject({ outcome: 'partly', confidence: 0.7 });
    });
  });
});
