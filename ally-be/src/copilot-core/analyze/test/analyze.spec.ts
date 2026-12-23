import { AnalyzeRuntime, parseResult, safeSvg } from '../analyze-runtime';
import { AnalyzeService } from '../analyze.service';
import type { SandboxPayload, SandboxResult } from '../analyze.types';
import { bindNumbers } from '../answer-numbers';

class FakeRuntime implements AnalyzeRuntime {
  readonly name = 'fake';
  readonly image = 'fake:1';
  payloads: SandboxPayload[] = [];
  constructor(private readonly answer: SandboxResult) {}
  async run(payload: SandboxPayload) {
    this.payloads.push(payload);
    return this.answer;
  }
}

const OK: SandboxResult = {
  ok: true,
  error: null,
  log: '',
  ms: 400,
  numbers: { total_flags: 12, top_share: 41.67 },
  tables: [
    {
      name: 'by_bot',
      columns: ['bot', 'flags'],
      rows: [
        ['A', 7],
        ['B', 5],
      ],
      total_rows: 2,
    },
  ],
  charts: [],
};

describe('AF3-X analyze', () => {
  it('runs masked files and leaves a receipt of inputs, code and outputs', async () => {
    const rt = new FakeRuntime(OK);
    const svc = new AnalyzeService(rt, 'k');
    const run = await svc.run({
      orgId: 'org-a',
      code: 'out.number("total_flags", 12)',
      datasets: [
        {
          name: 'flags',
          columns: [
            { key: 'bot', kind: 'keep' },
            { key: 'visitor', kind: 'name' },
          ],
          rows: [{ bot: 'A', visitor: 'Priya' }],
        },
      ],
    });
    expect(rt.payloads[0].files['flags.csv']).not.toContain('Priya');
    expect(run.receipt).toMatchObject({
      runtime: 'fake',
      org: 'org-a',
      inputs: [{ name: 'flags', rows: 1 }],
      outputs: {
        numbers: { total_flags: 12 },
        tables: [{ name: 'by_bot', rows: 2 }],
      },
      error: null,
    });
    expect(run.receipt.code_sha256).toHaveLength(64);
  });

  it('refuses without running: no runtime, empty or long code, bad file names', async () => {
    const off = await new AnalyzeService(null, 'k').run({
      orgId: 'o',
      code: 'x',
      datasets: [],
    });
    expect(off.result.error).toBe('runtime_unavailable');
    const rt = new FakeRuntime(OK);
    const svc = new AnalyzeService(rt, 'k');
    expect(
      (await svc.run({ orgId: 'o', code: ' ', datasets: [] })).result.error,
    ).toBe('bad_request');
    expect(
      (await svc.run({ orgId: 'o', code: 'x'.repeat(9000), datasets: [] }))
        .result.error,
    ).toBe('bad_request');
    expect(
      (
        await svc.run({
          orgId: 'o',
          code: 'x',
          datasets: [{ name: '../etc', columns: [], rows: [] }],
        })
      ).result.error,
    ).toBe('bad_request');
    expect(rt.payloads).toHaveLength(0);
  });
});

describe('AF3-X the runner answer is checked, never trusted', () => {
  it('drops bad names, non-numbers and unknown errors', () => {
    const r = parseResult(
      JSON.stringify({
        ok: true,
        numbers: { good: 3, 'Bad Name': 4, nan: 'x' },
        tables: [
          { name: 't', columns: ['a'], rows: [[1]] },
          { name: '../x', columns: [], rows: [] },
        ],
        charts: [],
        error: null,
      }),
    );
    expect(r.numbers).toEqual({ good: 3 });
    expect(r.tables.map((t) => t.name)).toEqual(['t']);
    expect(parseResult('not json').error).toBe('bad_output');
    expect(
      parseResult(JSON.stringify({ ok: false, error: 'rm -rf' })).error,
    ).toBe('code_failed');
  });

  it('calls a print flood "output too large"', () => {
    const r = parseResult(
      JSON.stringify({
        ok: false,
        error: 'code_failed',
        log: 'OSError: [Errno 27] File too large',
      }),
    );
    expect(r.error).toBe('output_too_large');
  });

  it('takes scripts, handlers and outside links out of a chart', () => {
    const svg = safeSvg(
      '<svg onload="alert(1)"><script>alert(2)</script><a href="https://evil.example">x</a><rect onclick=steal() /></svg>',
    );
    expect(svg).not.toMatch(/script|onload|onclick|evil/);
    expect(safeSvg('<html><svg></svg></html>')).toBe('');
  });
});

describe('AF3-X numbers come from the outputs by code', () => {
  const outputs = { numbers: OK.numbers, tables: OK.tables, charts: [] };

  it('fills each slot from the outputs', () => {
    const b = bindNumbers(
      '{{total_flags}} crisis flags; the top bot had {{top_share}}%.',
      outputs,
    );
    expect(b).toEqual({
      text: '12 crisis flags; the top bot had 41.67%.',
      invented: [],
    });
  });

  it('flags a number the model typed itself, or a slot with no output', () => {
    expect(bindNumbers('There were 14 flags.', outputs).invented).toEqual([
      '14',
    ]);
    expect(bindNumbers('{{missing}} flags', outputs).invented).toEqual([
      '{{missing}}',
    ]);
  });

  it('allows figures from the builder’s own words and the tables', () => {
    expect(
      bindNumbers('In the last 30 days, bot A had 7.', outputs, 'last 30 days')
        .invented,
    ).toEqual([]);
  });

  it('formats in Indian grouping', () => {
    const b = bindNumbers('{{n}}', {
      numbers: { n: 1234567 },
      tables: [],
      charts: [],
    });
    expect(b.text).toBe('12,34,567');
  });
});
