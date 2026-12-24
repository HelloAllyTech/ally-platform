import type { CopilotCoreDeps } from '../../gateway/copilot-deps';
import { bindAnalysisLines, analysisOf } from '../../relay/analysis-lines';
import { listColumnKind } from '../analyze-datasets.service';
import { AnalysisChartStore } from '../analysis-charts';
import { CopilotUploads } from '../uploads';
import {
  ANSWER_CHARS,
  analyzeAnswer,
  analyzeTool,
  liveAnalyzeDeps,
} from '../analyze-tool';
import { AnalyzeService } from '../analyze.service';
import type { AnalyzeRuntime } from '../analyze-runtime';
import type { Dataset, SandboxPayload } from '../analyze.types';

/** AF3-X step 4: `analyze` as the Copilot's look tool, and numbers bound by code. */
describe('AF3 analyze tool', () => {
  const claims = { chatbotId: 'bot-1', userId: 7 } as never;
  const DATA: Dataset[] = [
    {
      name: 'conversations',
      columns: [
        { key: 'day', kind: 'keep' },
        { key: 'person', kind: 'name' },
      ],
      rows: [
        { day: '2026-12-01', person: 'c-1' },
        { day: '2026-12-01', person: 'c-2' },
        { day: '2026-12-02', person: 'c-1' },
      ],
    },
  ];
  const seen: SandboxPayload[] = [];
  const runtime: AnalyzeRuntime = {
    name: 'fake',
    image: 'fake:1',
    async run(payload) {
      seen.push(payload);
      return {
        ok: true,
        error: null,
        log: '',
        ms: 5,
        numbers: { total: 3, people: 2 },
        tables: [
          {
            name: 'by_day',
            columns: ['day', 'n'],
            rows: [
              ['2026-12-01', 2],
              ['2026-12-02', 1],
            ],
            total_rows: 2,
          },
        ],
        charts: [],
      };
    },
  };
  const usageAsked: boolean[] = [];
  const deps = (opts: { createdBy?: number; org?: string | null } = {}) =>
    ({
      access: {
        assertMember: async () => ({
          chatbot: { id: 'bot-1', createdBy: opts.createdBy ?? 7 },
          isAuthor: true,
        }),
      },
      analyze: {
        ...liveAnalyzeDeps({
          service: new AnalyzeService(runtime, 'secret'),
          datasets: {
            orgOf: async () => ('org' in opts ? opts.org : 'org-a'),
            read: async (_ids: string[], o: { usageBots: string[] }) => {
              usageAsked.push(o.usageBots.length > 0);
              return DATA;
            },
          },
          charts: new AnalysisChartStore(),
          uploads: new CopilotUploads(),
        } as never),
      },
    }) as unknown as CopilotCoreDeps;

  it('lists the datasets with their columns and never a value', async () => {
    const got = (await analyzeTool(deps(), claims, {})) as any;
    expect(got.ok).toBe(true);
    expect(got.datasets).toEqual([
      expect.objectContaining({
        name: 'conversations',
        rows: 3,
        columns: [
          { key: 'day', kind: 'keep' },
          { key: 'person', kind: 'name' },
        ],
      }),
    ]);
    expect(JSON.stringify(got)).not.toContain('c-1');
    expect(got.how).toContain('out.number');
  });

  it('runs code over masked files and answers with outputs and a receipt', async () => {
    const got = (await analyzeTool(
      deps(),
      claims,
      { code: "out.number('total', 3)" },
      'call-1',
    )) as any;
    expect(got.ok).toBe(true);
    expect(got.numbers).toEqual({ total: 3, people: 2 });
    expect(got.tables[0].name).toBe('by_day');
    expect(got.receipt).toMatchObject({
      run_id: 'call-1',
      runtime: 'fake',
      outputs: { numbers: { total: 3, people: 2 } },
    });
    const csv = seen[seen.length - 1].files['conversations.csv'];
    expect(csv).not.toContain('c-1');
    expect(csv).toMatch(/PERSON_[0-9a-f]{10}/);
  });

  it('fits the gateway’s fence however big the tables are, and keeps charts out of it', () => {
    const big = Array.from({ length: 40 }, (_, i) => [
      `row ${i}`,
      'x'.repeat(300),
    ]);
    const answer = analyzeAnswer({
      result: {
        ok: true,
        error: null,
        log: '',
        ms: 1,
        numbers: { n: 1 },
        tables: [
          { name: 't', columns: ['a', 'b'], rows: big, total_rows: 900 },
        ],
        charts: [
          {
            name: 'c',
            title: 'C',
            svg: '<svg>' + 'p'.repeat(60_000),
            columns: ['a', 'b'],
            rows: big,
          },
        ],
      },
      receipt: {
        run_id: 'r',
        inputs: [],
        outputs: { numbers: {}, tables: [], charts: [] },
      },
    } as never) as any;
    expect(JSON.stringify(answer).length).toBeLessThanOrEqual(ANSWER_CHARS);
    expect(JSON.stringify(answer)).not.toContain('<svg');
    expect(answer.tables[0].total_rows).toBe(900);
    expect(answer.charts[0].chart_ref).toBe('r:c');
  });

  it('gives spend only to the bot’s creator', async () => {
    usageAsked.length = 0;
    await analyzeTool(deps({ createdBy: 7 }), claims, {});
    await analyzeTool(deps({ createdBy: 99 }), claims, {});
    expect(usageAsked).toEqual([true, false]);
  });

  it('says so when the sandbox is off or the org is unknown', async () => {
    const off = {
      ...deps(),
      analyze: { available: false },
    } as unknown as CopilotCoreDeps;
    expect(await analyzeTool(off, claims, {})).toMatchObject({
      refused: 'analyze_off',
    });
    expect(await analyzeTool(deps({ org: null }), claims, {})).toMatchObject({
      refused: 'org_unknown',
    });
  });

  it('treats a list field by its type and privacy', () => {
    const f = (type: string, extra: Record<string, unknown> = {}) => ({
      key: 'x',
      type,
      ...extra,
    });
    expect(listColumnKind(f('phone'), true)).toBe('phone');
    expect(listColumnKind(f('email'), false)).toBe('email');
    expect(
      listColumnKind(f('relation', { options: { to: 'contact' } }), true),
    ).toBe('name');
    expect(
      listColumnKind(f('relation', { options: { to: 'events' } }), true),
    ).toBe('id');
    expect(listColumnKind(f('text'), true)).toBe('text');
    expect(listColumnKind(f('text'), false)).toBe('keep');
    expect(listColumnKind(f('long_text'), false)).toBe('text');
    expect(
      listColumnKind(f('number', { privacy: { never_store: true } }), false),
    ).toBe('drop');
    expect(
      listColumnKind(f('text', { privacy: { masked: true } }), false),
    ).toBe('drop');
  });
});

describe('AF3 numbers bound in the relay', () => {
  const outputs = {
    numbers: { total: 1234, share: 12.5 },
    tables: [{ rows: [['Mon', 40]] }],
    charts: [],
  };
  const fact = (text: string) => ({
    text_id: 'L-1',
    values: { fact: text, source: 'x', outputs },
    source: 'read:0',
  });

  it('fills slots from the outputs and drops a figure nobody gave', () => {
    const got = bindAnalysisLines(
      [
        fact('{{total}} conversations in the last 30 days'),
        fact('{{share}}% were in Hindi'),
        fact('Monday had 40, the most'),
        fact('About 1500 people wrote'),
        fact('{{missing}} came back'),
        { text_id: 'P-1', values: { x: 1 } },
      ],
      'how many in the last 30 days?',
    );
    expect(got.dropped).toBe(2);
    expect(got.lines.map((l) => l.values?.fact ?? l.text_id)).toEqual([
      '1,234 conversations in the last 30 days',
      '12.5% were in Hindi',
      'Monday had 40, the most',
      'P-1',
    ]);
    expect(got.lines[0].values).not.toHaveProperty('outputs');
  });

  it('keeps the bound text when the language hook changed a number', () => {
    const got = bindAnalysisLines([fact('{{total}} conversations')], '');
    const rewritten = got.recheck([
      {
        ...got.lines[0],
        values: { ...got.lines[0].values, fact: '1,243 बातचीत' },
      },
    ]);
    expect(rewritten[0].values?.fact).toBe('1,234 conversations');
    const kept = got.recheck([
      {
        ...got.lines[0],
        values: { ...got.lines[0].values, fact: '1,234 बातचीत' },
      },
    ]);
    expect(kept[0].values?.fact).toBe('1,234 बातचीत');
  });

  it('takes a chart’s SVG by its ref and cleans it again for the panel', async () => {
    const store = new AnalysisChartStore();
    await store.keep(
      'bot-1',
      'run-1:by_day',
      '<svg><script>alert(1)</script><rect onclick="x()"/></svg>',
    );
    const chart = await analysisOf(
      {
        text_id: 'AN-1',
        values: {
          name: 'by_day',
          title: 'By day',
          columns: ['day', 'n'],
          rows: [['Mon', 40]],
          chart_ref: 'run-1:by_day',
        },
      },
      store,
      'bot-1',
    );
    expect(chart.svg).toContain('<rect');
    expect(chart.kind).toBe('chart');
    expect(chart.svg).not.toContain('script');
    expect(chart.svg).not.toContain('onclick');
  });
});
