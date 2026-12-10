import { LanguageAnalyticsRepository } from 'src/analytics/repository/language-analytics.repository';
import { LanguageMixAnalyticsRepository } from 'src/analytics/repository/language-mix-analytics.repository';
import {
  bugItems,
  languageQualityItems,
  spendItems,
  usageItems,
  webItems,
  windowOf,
} from '../interview/research-sources';
import {
  HubResearchSources,
  HubWebResearch,
  SqlBugReportCounts,
} from '../interview/research-sources.service';
import { cleanFindings, sourceHits } from '../interview/interview.rules';
// The class `two_sources` reads (chunk 10n): every ref here must land in a real class.
import { sourceClassOf as twoSourcesClass } from '../old-roadmap/old-roadmap.rules';
const sourceClassOf = (sourceRef: string) => twoSourcesClass({ sourceRef });

const W = { from: '2026-09-10', to: '2026-12-09', label: 'last 90 days' };
const TEST_ORG = /"isTestOrganization" = true/;

/** A DataSource that records every SQL string and answers with `rows`. */
const recordingDb = (rows: unknown[] = []) => {
  const sql: string[] = [];
  return {
    sql,
    query: jest.fn(async (q: string) => {
      sql.push(q);
      return rows;
    }),
  };
};

describe('chunk 10o: research sources, shaping', () => {
  it('states the window and the analytics: class on every usage item', () => {
    const items = usageItems({
      range: '90d',
      window: W,
      summary: {
        totalUsers: 900,
        activeUsers: 120,
        simulationsCompleted: 450,
        retentionRatePct: 61.5,
      },
      completedByBucket: [
        { bucket: '2026-10-01', count: 200 },
        { bucket: '2026-11-01', count: 250 },
      ],
      mix: {
        labels: ['English', 'Hindi'],
        points: [
          { bucket: '2026-10-01', label: 'English', sessions: 150 },
          { bucket: '2026-11-01', label: 'English', sessions: 150 },
          { bucket: '2026-11-01', label: 'Hindi', sessions: 100 },
        ],
        totalSessions: 400,
        unknownSessions: 0,
      },
    });
    expect(items.every((i) => sourceClassOf(i.sourceRef) === 'analytics')).toBe(
      true,
    );
    expect(
      items.every((i) => i.sourceRef.includes('2026-09-10..2026-12-09')),
    ).toBe(true);
    expect(items[0].text).toMatch(/120 people practised/);
    expect(items[0].text).toMatch(/test organisations excluded/);
    const hindi = items.find((i) => i.title.includes('Hindi'))!;
    // 100 of 400 completed roleplays.
    expect(hindi.text).toMatch(
      /100 completed roleplays in Hindi .* 25% of 400/,
    );
    expect(hindi.sourceRef).toMatch(
      /^analytics:roleplays-by-language\/hindi \/analytics\?tab=highlights&sub=curriculum&range=90d/,
    );
  });

  it('reports language-judge errors per 100 AI turns by language, with the judge version', () => {
    const items = languageQualityItems({
      range: '90d',
      window: W,
      judgeModel: 'gpt-x',
      judgePromptVersion: 'v7',
      sessionsJudged: 300,
      turnsJudged: 6000,
      totalWeightedRatePer100: 10.2,
      rateByLanguage: [
        {
          language: 'Hindi',
          sessionsJudged: 100,
          nTurns: 2000,
          weightedRatePer100: 13.4,
        },
        {
          language: 'English',
          sessionsJudged: 200,
          nTurns: 4000,
          weightedRatePer100: 8.5,
        },
        {
          language: 'Tamil',
          sessionsJudged: 0,
          nTurns: 0,
          weightedRatePer100: 0,
        },
      ],
      errorRateByDimension: [
        { dimension: 'fluency', weightedRatePer100: 4.1, nTurns: 6000 },
        { dimension: 'register', weightedRatePer100: 0, nTurns: 6000 },
      ],
    });
    const hindi = items.find((i) => i.title.includes('Hindi'))!;
    expect(hindi.text).toMatch(
      /^Hindi: 13.4 severity-weighted language-judge errors per 100 judged AI turns/,
    );
    expect(hindi.text).toMatch(/judge gpt-x prompt v7/);
    expect(hindi.sourceRef).toMatch(
      /^analytics:language-quality\/hindi .*tab=language&range=90d&lang=Hindi/,
    );
    // A language with no judged turns says nothing.
    expect(items.some((i) => i.title.includes('Tamil'))).toBe(false);
    expect(items.find((i) => i.title.includes('dimension'))!.text).toMatch(
      /fluency 4.1/,
    );
    expect(items.find((i) => i.title.includes('dimension'))!.text).not.toMatch(
      /register/,
    );
  });

  it('nothing judged means no language items', () => {
    expect(
      languageQualityItems({
        range: '30d',
        window: W,
        judgeModel: null,
        judgePromptVersion: null,
        sessionsJudged: 0,
        turnsJudged: 0,
        totalWeightedRatePer100: 0,
        rateByLanguage: [],
        errorRateByDimension: [],
      }),
    ).toEqual([]);
  });

  it('sums AI spend over models per task, ranked, with shares', () => {
    const items = spendItems({
      range: '30d',
      window: W,
      points: [
        { task: 'roleplay', estimatedCostUsd: 30, calls: 100 },
        { task: 'roleplay', estimatedCostUsd: 10, calls: 50 },
        { task: 'debrief', estimatedCostUsd: 10, calls: 20 },
      ],
    });
    expect(items[0].text).toMatch(
      /\$50 between 2026-09-10 and 2026-12-09 across 2 AI tasks/,
    );
    expect(items[1].title).toMatch(/roleplay/);
    expect(items[1].text).toMatch(
      /estimated \$40 over 150 calls .* 80% of all AI spend/,
    );
    expect(items[1].sourceRef).toMatch(
      /^analytics:ai-spend\/roleplay \/analytics\?tab=cost&range=30d/,
    );
  });

  it('bug reports are counts and titles under bugs:, never reporters', () => {
    const items = bugItems(
      {
        byStage: [
          { stage: 'triage', n: 4 },
          { stage: 'released', n: 6 },
        ],
        recent: [
          {
            code: 'OPP-0901',
            stage: 'triage',
            createdAt: '2026-12-01',
            title: 'Mic stops',
          },
        ],
      },
      {
        findings: [
          { id: 'f1', repo: 'ally-be', status: 'open', title: 'Null deref' },
        ],
      },
    );
    expect(items.map((i) => i.sourceRef)).toEqual([
      'bugs:reports-by-stage /roadmap/bugs',
      'bugs:OPP-0901',
      'bugs:finding/f1',
    ]);
    expect(items[0].text).toMatch(
      /10 bug reports .*test organisations excluded/,
    );
    expect(new Set(items.map((i) => sourceClassOf(i.sourceRef)))).toEqual(
      new Set(['bugs']),
    );
    expect(sourceClassOf('web:https://a.example/x')).toBe('web');
    expect(sourceClassOf('manual:roleplays')).toBe('manual');
    expect(sourceClassOf('interviews:Call 2026-12-01')).toBe('interviews');
    expect(sourceClassOf('roadmap:ux-signal/1')).toBe('roadmap');
  });

  it('web items keep http(s) pages only, once each, capped', () => {
    const items = webItems(
      [
        { url: 'https://a.example', title: 'A', text: 'x' },
        { url: 'https://a.example', title: 'A again' },
        { url: 'ftp://b.example', title: 'B' },
        { url: 'https://c.example', title: '' },
      ],
      5,
    );
    expect(items.map((i) => [i.title, i.sourceRef])).toEqual([
      ['A', 'web:https://a.example'],
      ['https://c.example', 'web:https://c.example'],
    ]);
    expect(
      webItems([{ url: 'https://a.example' }, { url: 'https://b.example' }], 1),
    ).toHaveLength(1);
  });

  it('windowOf states the window in days', () => {
    expect(windowOf('30d', new Date('2026-12-09T10:00:00Z'))).toEqual({
      from: '2026-11-09',
      to: '2026-12-09',
      label: 'last 30 days',
    });
  });

  it('a finding citing an item gets the item ref; an unprefixed hit keeps the model ref', () => {
    const seen = sourceHits({
      items: [
        {
          title: 'Analytics: AI spend, last 30 days',
          text: 'Estimated AI spend $50 between 2026-11-09 and 2026-12-09.',
          sourceRef:
            'analytics:ai-spend /analytics?tab=cost&range=30d 2026-11-09..2026-12-09',
        },
      ],
      hits: [{ path: 'ally-be/src/llm', text: 'the registry' }],
    });
    expect(seen[0].ref).toMatch(/^analytics:ai-spend/);
    expect(seen[1].ref).toBeUndefined();
    const { kept } = cleanFindings(
      'r',
      0,
      [
        {
          criterionKey: 'k',
          text: 'AI spend was $50 in the last 30 days.',
          sourceLabel: 'Analytics: AI spend, last 30 days',
          sourceRef: 'whatever',
        },
        {
          criterionKey: 'k',
          text: 'The registry lists every call.',
          sourceLabel: 'ally-be/src/llm',
          sourceRef: 'ally-be/src/llm',
        },
      ],
      ['k'],
      seen,
    );
    expect(kept.map((f) => f.sourceRef)).toEqual([
      'analytics:ai-spend /analytics?tab=cost&range=30d 2026-11-09..2026-12-09',
      'ally-be/src/llm',
    ]);
  });
});

describe('chunk 10o: research sources, the reused services', () => {
  const strategyTools = {
    call: jest.fn(async (tool: string) => {
      if (tool === 'manual_search')
        return {
          ok: true,
          summary: '',
          result: {
            ok: true,
            hits: [
              {
                slug: 'roleplays',
                title: 'Roleplays',
                snippet: 'Practise a call.',
              },
            ],
          },
        };
      if (tool === 'known_bugs')
        return { ok: true, summary: '', result: { ok: true, findings: [] } };
      return { ok: false, summary: '', result: { ok: false, error: 'down' } };
    }),
  };
  const language = {
    getLanguageQuality: jest.fn(async () => ({
      judgeModel: 'gpt-x',
      judgePromptVersion: 'v7',
      sessionsJudged: 10,
      turnsJudged: 200,
      totalWeightedRatePer100: 9,
      rateByLanguage: [
        {
          language: 'Hindi',
          sessionsJudged: 10,
          nTurns: 200,
          weightedRatePer100: 9,
        },
      ],
      errorRateByDimension: [],
      // Quoted turns: never read out.
      errorLog: [{ quote: 'SECRET LEARNER WORDS' }],
    })),
  };
  const make = () =>
    new HubResearchSources(
      { getOverview: jest.fn(), getTokenConsumption: jest.fn() } as never,
      { getLanguageMix: jest.fn() } as never,
      language as never,
      strategyTools as never,
      { counts: jest.fn(async () => ({ byStage: [], recent: [] })) },
    );

  it('reads the Language tab service, aggregates only, and caches one read per window', async () => {
    const s = make();
    const a = await s.run(
      'analytics_language_quality',
      { range: '90d' },
      'run-1',
    );
    await s.run('analytics_language_quality', { range: '90d' }, 'run-2');
    expect(language.getLanguageQuality).toHaveBeenCalledTimes(1);
    expect(language.getLanguageQuality).toHaveBeenCalledWith({ range: '90d' });
    expect(JSON.stringify(a)).not.toContain('SECRET');
    expect(a.class).toBe('analytics');
    expect(a.window).toBeDefined();
  });

  it('an unknown range reads as 90 days', async () => {
    language.getLanguageQuality.mockClear();
    await make().run('analytics_language_quality', { range: 'all' }, 'r');
    expect(language.getLanguageQuality).toHaveBeenCalledWith({ range: '90d' });
  });

  it('re-labels the Strategy Agent tools under their class, and passes failures on', async () => {
    const s = make();
    const m = await s.run('manual_search', { query: 'roleplay' }, 'r');
    expect(m.items).toEqual([
      {
        title: 'Product Manual: Roleplays',
        text: 'Practise a call.',
        sourceRef: 'manual:roleplays',
      },
    ]);
    expect(strategyTools.call).toHaveBeenCalledWith(
      'manual_search',
      { query: 'roleplay' },
      expect.objectContaining({ userId: null, runId: 'r' }),
    );
    expect(await s.run('user_interviews', {}, 'r')).toEqual({
      ok: false,
      class: 'interviews',
      error: 'down',
    });
  });
});

describe('chunk 10o: test organisations are excluded', () => {
  it('bug report counts and titles exclude test-org reports and never read reporters', async () => {
    const db = recordingDb();
    await new SqlBugReportCounts(db as never).counts('mic');
    expect(db.sql).toHaveLength(2);
    for (const q of db.sql) {
      expect(q).toMatch(TEST_ORG);
      expect(q).toMatch(/o\.type = 'bug'/);
      expect(q).not.toMatch(/reporterContext|createdBy|email|name/i);
    }
  });

  it('the language judge aggregates the tool reads exclude test orgs', async () => {
    const db = recordingDb();
    const repo = new LanguageAnalyticsRepository(db as never);
    const f = { start: new Date(), judgeModel: 'm', judgePromptVersion: 'v' };
    await repo.latestJudgeVersion();
    await repo.sessionTotalsByLanguage(f);
    await repo.weightedByLanguage(f);
    expect(db.sql).toHaveLength(3);
    for (const q of db.sql) expect(q).toMatch(TEST_ORG);
  });

  it('roleplays by language exclude test orgs', async () => {
    const db = recordingDb();
    await new LanguageMixAnalyticsRepository(
      db as never,
    ).getSessionsByBucketAndLanguage(
      new Date('2026-09-01'),
      new Date('2026-12-01'),
      'month' as never,
    );
    expect(db.sql.join('\n')).toMatch(TEST_ORG);
  });
});

describe('chunk 10o: the web search switch', () => {
  const llm = {
    webResearchTarget: jest.fn(() => ({
      provider: 'anthropic',
      model: 'claude-haiku-5-5',
    })),
  };

  it('is on by default and uses the Strategy web researcher pick (the cheaper one)', async () => {
    const web = new HubWebResearch(recordingDb([]) as never, llm as never);
    expect(await web.target()).toEqual({ model: 'claude-haiku-5-5' });
    expect(llm.webResearchTarget).toHaveBeenCalledWith({}, true);
  });

  it('is off with the Hub setting off', async () => {
    const web = new HubWebResearch(
      recordingDb([{ researchWebSearch: false }]) as never,
      llm as never,
    );
    expect(await web.target()).toBeNull();
  });

  it('is off with no Anthropic key', async () => {
    const web = new HubWebResearch(
      recordingDb([{ researchWebSearch: true }]) as never,
      { webResearchTarget: () => null } as never,
    );
    expect(await web.target()).toBeNull();
  });
});
