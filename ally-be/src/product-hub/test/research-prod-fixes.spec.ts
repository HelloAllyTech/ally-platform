import type {
  AgentGatewayAgent,
  AgentGatewayCallContext,
} from 'src/agent-gateway/agent-gateway.types';
import { fenceScrubDeep } from 'src/strategy-agent/util/strategy-fence.util';
import { PieceStateService } from '../pieces/piece-state.service';
import { InterviewGatewayTools } from '../interview/interview-gateway-tools.service';
import { InterviewService } from '../interview/interview.service';
import type { StrategyLinkPort } from '../interview/strategy-link.service';
import { HUB_GATEWAY_AGENT } from '../interview/interview.constants';
import { FakeAi, MemoryInterviewStore } from './interview-world';
import { crit, FakeJudge, IDEA, ME, MemoryStore, World } from './piece-world';
import {
  checkQuestion,
  cleanFindings,
  evidencePlanAsked,
  sourceHits,
  type QuestionFacts,
} from '../interview/interview.rules';
import {
  EVIDENCE_PLAN_QUESTION,
  HUB_EVIDENCE_PLAN_FORMAT,
  INTERVIEW_LIMITS,
} from '../interview/interview.constants';
import {
  languageName,
  languageQualityItems,
  onlyLanguages,
  spendItems,
} from '../interview/research-sources';
import {
  HubResearchSources,
  SqlBugReportCounts,
} from '../interview/research-sources.service';

/**
 * Prod, 12-10 (be-v1.344.0): a deep pass on the PRD read the language-quality and AI-spend
 * analytics, sent findings citing them, and `hub_record_research` recorded none. The gateway's
 * data fence (`fenceScrubDeep`, the agent's `fence`) rewrites what the model reads: an analytics
 * ref's window `2026-09-11..2026-12-10` is 16 digits, so it reaches the model as `[phone]`, while
 * `seen` keeps the hit as the tool returned it. A finding citing the ref the model was given never
 * matched.
 */
const W = { from: '2026-09-11', to: '2026-12-10', label: 'last 90 days' };

/** The two analytics answers as prod's tools returned them. */
const toolAnswers = () => [
  {
    ok: true,
    class: 'analytics',
    window: W,
    items: languageQualityItems({
      range: '90d',
      window: W,
      judgeModel: 'gemini-2.5-flash',
      judgePromptVersion: 'v9',
      sessionsJudged: 705,
      turnsJudged: 14_210,
      totalWeightedRatePer100: 65.4,
      rateByLanguage: [
        {
          language: 'hi-IN',
          sessionsJudged: 300,
          nTurns: 6000,
          weightedRatePer100: 80.2,
        },
        {
          language: 'kn-IN',
          sessionsJudged: 120,
          nTurns: 2400,
          weightedRatePer100: 71.9,
        },
        {
          language: 'en-IN',
          sessionsJudged: 285,
          nTurns: 5810,
          weightedRatePer100: 30.1,
        },
      ],
      errorRateByDimension: [
        { dimension: 'fluency', weightedRatePer100: 20.1, nTurns: 14_210 },
      ],
    }),
  },
  {
    ok: true,
    class: 'analytics',
    window: W,
    items: spendItems({
      range: '90d',
      window: W,
      points: [{ task: 'judge', estimatedCostUsd: 2040.23, calls: 9000 }],
    }),
  },
];

describe('prod 12-10: research findings citing analytics are recorded', () => {
  const answers = toolAnswers();
  // What `looked` stores (the raw answer) and what the model reads (the fenced answer).
  const seen = answers.flatMap((a) => sourceHits(a));
  const modelSaw = answers.map((a) => fenceScrubDeep(a));
  const overall = modelSaw[0].items[0];
  const spend = modelSaw[1].items[0];

  it('the model reads the analytics window as [phone], while seen keeps it whole', () => {
    expect(answers[0].items[0].sourceRef).toBe(
      'analytics:language-quality /analytics?tab=language&range=90d 2026-09-11..2026-12-10',
    );
    expect(overall.sourceRef).toBe(
      'analytics:language-quality /analytics?tab=language&range=90d [phone]',
    );
    expect(seen.map((h) => h.ref)).toContain(answers[0].items[0].sourceRef);
  });

  it('keeps a finding that cites the ref as the model was given it, with the real ref', () => {
    const { kept, dropped, droppedReasons } = cleanFindings(
      'run',
      0,
      [
        {
          criterionKey: 'independent_evidence',
          text: '65.4 severity-weighted language-judge errors per 100 judged AI turns across 705 judged roleplays.',
          // A shortened label (not the item's title), and the fenced ref.
          sourceLabel: 'Analytics: language quality, last 90 days',
          sourceRef: overall.sourceRef,
          outcome: 'answered',
        },
        {
          criterionKey: 'independent_evidence',
          text: 'Estimated AI spend $2,040.23 in the last 90 days.',
          sourceLabel: spend.sourceRef,
          sourceRef: spend.sourceRef,
          outcome: 'partly',
        },
      ],
      ['independent_evidence', 'user_story'],
      seen,
    );
    expect(dropped).toBe(0);
    expect(droppedReasons).toEqual([]);
    expect(kept.map((f) => f.sourceRef)).toEqual([
      'analytics:language-quality /analytics?tab=language&range=90d 2026-09-11..2026-12-10',
      'analytics:ai-spend /analytics?tab=cost&range=90d 2026-09-11..2026-12-10',
    ]);
    expect(kept[0].outcome).toBe('answered');
  });

  it('a per-language finding gets that language’s ref, not the overall one', () => {
    const hindi = modelSaw[0].items.find((i) => i.title.includes('Hindi'))!;
    const { kept } = cleanFindings(
      'run',
      0,
      [
        {
          criterionKey: 'independent_evidence',
          text: 'Hindi roleplays: 80.2 errors per 100 judged AI turns.',
          sourceLabel: hindi.title,
          sourceRef: hindi.sourceRef,
          outcome: 'answered',
        },
      ],
      ['independent_evidence'],
      seen,
    );
    expect(kept[0].sourceRef).toBe(
      'analytics:language-quality/hi-in /analytics?tab=language&range=90d&lang=hi-IN 2026-09-11..2026-12-10',
    );
  });

  it('says why each dropped finding was dropped', () => {
    const many = Array.from(
      { length: INTERVIEW_LIMITS.FINDINGS_PER_CALL + 1 },
      () => ({
        criterionKey: 'user_story',
        text: 't',
        sourceLabel: overall.title,
      }),
    );
    const out = cleanFindings(
      'run',
      0,
      [
        { criterionKey: 'nope', text: 't', sourceLabel: 'x' },
        { criterionKey: '[user_story]', text: '', sourceLabel: 'x' },
        { criterionKey: 'user_story', text: 't', sourceLabel: '' },
        {
          criterionKey: 'user_story',
          text: 't',
          sourceLabel: 'A page nobody looked up',
        },
        ...many,
      ],
      ['user_story'],
      seen,
    );
    expect(out.droppedReasons.slice(0, 4)).toEqual([
      { criterionKey: 'nope', sourceLabel: 'x', reason: 'unknown_check' },
      { criterionKey: 'user_story', sourceLabel: 'x', reason: 'no_text' },
      { criterionKey: 'user_story', sourceLabel: '', reason: 'no_source' },
      {
        criterionKey: 'user_story',
        sourceLabel: 'A page nobody looked up',
        reason: 'source_not_returned',
      },
    ]);
    // Everything past the per-call limit is counted as over the limit.
    expect(out.dropped).toBe(4 + 4 + 1);
    expect(out.droppedReasons.length).toBeLessThanOrEqual(10);
  });

  it('still drops a finding whose source no lookup returned', () => {
    const { kept, droppedReasons } = cleanFindings(
      'run',
      0,
      [
        {
          criterionKey: 'independent_evidence',
          text: 'Usage doubled.',
          sourceLabel: 'analytics:usage /analytics?tab=highlights [phone]',
          sourceRef: 'analytics:usage /analytics?tab=highlights [phone]',
        },
      ],
      ['independent_evidence'],
      seen,
    );
    expect(kept).toEqual([]);
    expect(droppedReasons[0].reason).toBe('source_not_returned');
  });
});

describe('prod 12-10: per-language language quality', () => {
  it('names each judged language, so Hindi and Kannada can be cited', () => {
    expect(languageName('hi-IN')).toBe('Hindi (hi-IN)');
    expect(languageName('kn')).toBe('Kannada (kn)');
    expect(languageName('Hindi')).toBe('Hindi');
    expect(languageName('xx-YY')).toBe('xx-YY');
    const titles = toolAnswers()[0].items.map((i) => i.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        'Analytics: Hindi (hi-IN) roleplay language quality, last 90 days',
        'Analytics: Kannada (kn-IN) roleplay language quality, last 90 days',
      ]),
    );
  });

  it('narrows to the languages asked for, keeping the overall rate', () => {
    const items = toolAnswers()[0].items;
    const out = onlyLanguages(items, ['Hindi', 'kn']);
    expect(out.matched).toBe(true);
    expect(out.items.map((i) => i.title)).toEqual([
      'Analytics: roleplay language quality, all languages, last 90 days',
      'Analytics: Hindi (hi-IN) roleplay language quality, last 90 days',
      'Analytics: Kannada (kn-IN) roleplay language quality, last 90 days',
      'Analytics: language errors by dimension, last 90 days',
    ]);
    expect(onlyLanguages(items, ['Tamil'])).toEqual({ items, matched: false });
  });

  it('the tool takes `languages` and says when none was judged', async () => {
    const language = {
      getLanguageQuality: jest.fn(async () => ({
        judgeModel: 'm',
        judgePromptVersion: 'v',
        sessionsJudged: 10,
        turnsJudged: 200,
        totalWeightedRatePer100: 9,
        rateByLanguage: [
          {
            language: 'hi-IN',
            sessionsJudged: 5,
            nTurns: 100,
            weightedRatePer100: 12,
          },
          {
            language: 'en-IN',
            sessionsJudged: 5,
            nTurns: 100,
            weightedRatePer100: 6,
          },
        ],
        errorRateByDimension: [],
      })),
    };
    const s = new HubResearchSources(
      {} as never,
      {} as never,
      language as never,
      {} as never,
    );
    const hi = await s.run(
      'analytics_language_quality',
      { languages: ['Hindi'] },
      'r',
    );
    expect((hi.items as { title: string }[]).map((i) => i.title)).toEqual([
      'Analytics: roleplay language quality, all languages, last 90 days',
      'Analytics: Hindi (hi-IN) roleplay language quality, last 90 days',
    ]);
    const ta = await s.run(
      'analytics_language_quality',
      { languages: ['Tamil'] },
      'r',
    );
    expect(ta.note).toMatch(/No judged roleplays in Tamil/);
    expect((ta.items as unknown[]).length).toBe(3);
    // One read per window, whatever the languages.
    expect(language.getLanguageQuality).toHaveBeenCalledTimes(1);
  });
});

describe('prod 12-10: bug_reports reads the real tenant column', () => {
  it('filters test organisations on roadmap_opportunities.tenant_id', async () => {
    const sql: string[] = [];
    const db = {
      query: jest.fn(async (q: string) => {
        sql.push(q);
        return [];
      }),
    };
    await new SqlBugReportCounts(db as never).counts('mic');
    for (const q of sql) {
      expect(q).toContain('o."tenant_id"');
      expect(q).not.toContain('"tenantId"');
    }
  });
});

describe('prod 12-10: the evidence-plan card is asked even after two asks', () => {
  const card = (n: number, format = 'open'): QuestionFacts => ({
    id: `q${n}`,
    criterionKeys: ['independent_evidence'],
    text: `Where else have you seen this need? (${n})`,
    status: 'answered',
    answer: 'Everyone says so.',
    createdAt: new Date(2026, 11, n),
    answeredAt: new Date(2026, 11, n),
    format,
  });
  const draft = {
    criterionKeys: ['independent_evidence'],
    text: 'Who else has asked for this?',
    why: 'w',
  };

  it('the check asked twice, no source, plan never asked: the plan card', () => {
    const out = checkQuestion(
      draft,
      ['independent_evidence'],
      [card(1), card(2)],
      [],
      {},
      ['independent_evidence'],
    );
    expect(out).toMatchObject({
      ok: true,
      question: {
        criterionKeys: ['independent_evidence'],
        text: EVIDENCE_PLAN_QUESTION,
        format: HUB_EVIDENCE_PLAN_FORMAT,
      },
    });
  });

  it('once the plan card was asked, the check is asked no more', () => {
    const plan = { ...card(3), format: HUB_EVIDENCE_PLAN_FORMAT };
    expect(evidencePlanAsked([card(1), plan], 'independent_evidence')).toBe(
      true,
    );
    expect(
      checkQuestion(
        draft,
        ['independent_evidence'],
        [card(1), card(2), plan],
        [],
        {},
        ['independent_evidence'],
      ),
    ).toMatchObject({ ok: false, refused: 'asked_enough' });
  });

  it('a withdrawn plan card does not count as asked', () => {
    const plan = {
      ...card(3),
      format: HUB_EVIDENCE_PLAN_FORMAT,
      status: 'withdrawn' as const,
    };
    expect(evidencePlanAsked([plan], 'independent_evidence')).toBe(false);
  });

  it('a check with a source found keeps the two-asks limit', () => {
    expect(
      checkQuestion(
        draft,
        ['independent_evidence'],
        [card(1), card(2)],
        [],
        {},
        [],
      ),
    ).toMatchObject({ ok: false, refused: 'asked_enough' });
  });
});

describe('prod 12-10: the context offers the plan card for a check asked twice', () => {
  let w: World;
  let store: MemoryInterviewStore;
  let pieces: PieceStateService;
  let agent: AgentGatewayAgent;
  const toggles = () => ({ hasToggle: jest.fn(async () => true) }) as never;
  const link = {
    statements: async () => ({ version: 1, statements: [] }),
    element: async () => null,
    owner: async () => null,
    fileCard: async () => 'x',
    cardOutcome: async () => null,
  } as unknown as StrategyLinkPort;
  const call = async (tool: string, runId: string) => {
    const t = agent.tools.find((x) => x.name === tool)!;
    const ctx: AgentGatewayCallContext = {
      agent: HUB_GATEWAY_AGENT,
      runId,
      tool,
    };
    return agent.fence(await t.run({}, ctx)) as Record<string, unknown>;
  };
  const lastRun = () => store.runRows[store.runRows.length - 1];
  const ask = async (format = 'open') => {
    const id = (await store.insertQuestion({
      ideaId: IDEA,
      ideaPieceId: lastRun().ideaPieceId,
      runId: lastRun().id,
      criterionKeys: ['independent_evidence'],
      text: `Where else have you seen this need? (${store.questionRows.length})`,
      why: 'w',
      researchNote: null,
      format,
      options: [],
    }))!;
    await store.settleQuestion(IDEA, id, 'answered', 'Everyone says so.');
  };

  beforeEach(async () => {
    w = new World();
    w.ideas.set(IDEA, {
      id: IDEA,
      ownerUserId: ME,
      state: 'in_interview',
      typeId: 't-feature',
    });
    w.criteria.push(crit('s-case-1', 'independent_evidence', 'two_sources'));
    pieces = new PieceStateService(new MemoryStore(w), new FakeJudge());
    await pieces.pin(ME, IDEA);
    store = new MemoryInterviewStore();
    store.ideas.set(IDEA, {
      id: IDEA,
      ownerUserId: ME,
      state: 'in_interview',
      title: 'Hindi roleplays',
      words: 'Hindi roleplays make too many language errors.',
    });
    new InterviewGatewayTools(
      { register: (a: AgentGatewayAgent) => (agent = a) } as never,
      store,
      pieces,
      {} as never,
      toggles(),
      link,
    ).onModuleInit();
    await new InterviewService(
      store,
      new FakeAi(),
      pieces,
      toggles(),
      { gatewayUrl: () => 'http://be', sign: jest.fn(() => 't') } as never,
      {
        resolve: jest.fn(async () => ({
          model: 'gpt-4o-mini',
          provider: 'openai',
          tierModel: 'gpt-4o-mini',
        })),
      } as never,
      { getPromptByCode: jest.fn(async (c: string) => `prompt ${c}`) } as never,
      link,
    ).start(ME, IDEA);
  });

  it('asked twice with no source: askable, and listed for the plan card', async () => {
    await ask();
    await ask();
    const ctx = await call('hub_interview_context', lastRun().id);
    expect(ctx.evidencePlan).toEqual(['independent_evidence']);
    expect(ctx.askedEnough).not.toContain('independent_evidence');
  });

  it('once the plan card was asked, it waits like any check asked enough', async () => {
    await ask();
    await ask();
    await ask(HUB_EVIDENCE_PLAN_FORMAT);
    const ctx = await call('hub_interview_context', lastRun().id);
    expect(ctx.evidencePlan).toEqual([]);
    expect(ctx.askedEnough).toContain('independent_evidence');
  });
});
