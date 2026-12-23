import type { CopilotCoreDeps } from '../../gateway/copilot-deps';
import { actionLogTool } from '../action-log';
import { CopilotAcross } from '../copilot-across.service';
import type { ScopedBot } from '../cross-bot-scope';
import { AnalysisChartStore } from '../../analyze/analysis-charts';
import { CopilotUploads } from '../../analyze/uploads';
import { analyzeTool, liveAnalyzeDeps } from '../../analyze/analyze-tool';
import { AnalyzeService } from '../../analyze/analyze.service';
import type { AnalyzeRuntime } from '../../analyze/analyze-runtime';

/** AF3-M 4: the action log, across one organisation's bots, and analyze's receipts kept for it. */
describe('AF3 action log', () => {
  const HELP: ScopedBot = {
    id: '58b423fe-43f4-416f-81fa-74c95d95c6db',
    name: 'Sahyog Saathi Helpline',
    home: true,
    usage: true,
    status: 'live',
  };
  const CAMPS: ScopedBot = {
    id: '23a1c7f2-029b-47df-a875-19661e3be668',
    name: 'Sahyog Health Camps',
    home: false,
    usage: true,
    status: 'live',
  };

  const across = (
    receipts: Record<string, unknown[]>,
    history: Record<string, any[]> = {},
  ) =>
    new CopilotAcross(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {
        query: async (_sql: string, [ids]: [string[]]) =>
          ids.map((id) => ({ chatbot_id: id, receipts: receipts[id] ?? [] })),
      } as never,
      {
        history: async (id: string) => history[id] ?? [],
        namesOf: async () => new Map([[74, 'Priya Nair']]),
      } as never,
    );

  it('lists the Copilot’s changes and analyses across the bots, newest first, each with an Open to its History', async () => {
    const log = await across(
      {
        [HELP.id]: [
          {
            run_id: 'r1',
            at: '2026-12-22T10:00:00Z',
            user_id: 72,
            bots: [HELP.name],
            inputs: [{ name: 'conversations', rows: 210, sha256: 'x' }],
            outputs: {
              numbers: { total: 210 },
              tables: [],
              charts: ['weekly'],
            },
            ok: true,
            code_sha256: 'abcdef0123456789',
          },
        ],
      },
      {
        [CAMPS.id]: [
          {
            at: '2026-12-23T09:00:00Z',
            by: 'The copilot, after you approved it',
            summary: 'Greeting changed. Live now.',
            state: 'live',
            undone: false,
            action: 'undo',
          },
        ],
      },
    ).actionLog(72, [HELP, CAMPS], 30);
    expect(log.map((e) => e.kind)).toEqual(['change', 'analysis']);
    expect(log[0]).toMatchObject({
      bot: CAMPS.name,
      can_undo: true,
      open: `/assistants/${CAMPS.id}?section=history`,
    });
    expect(log[1]).toMatchObject({
      bot: HELP.name,
      by: 'You',
      datasets: [{ name: 'conversations', rows: 210 }],
      gave: { numbers: ['total'], tables: [], charts: ['weekly'] },
      code_sha256: 'abcdef012345',
    });
    // The code itself stays in the receipt; the log says what ran by its hash.
    expect(JSON.stringify(log)).not.toContain('import pandas');
  });

  it('never shows an analysis that read a bot outside the reader’s scope', async () => {
    const log = await across({
      [HELP.id]: [
        {
          run_id: 'r2',
          at: '2026-12-22T10:00:00Z',
          user_id: 72,
          bots: [HELP.name, CAMPS.name],
          outputs: { numbers: { camps_total: 3 } },
        },
      ],
    }).actionLog(74, [HELP], 30);
    expect(log).toEqual([]);
  });

  it('the tool reads the scope’s bots only, and counts a name outside it', async () => {
    const asked: string[][] = [];
    const deps = {
      access: { assertMember: async () => ({ chatbot: { id: HELP.id } }) },
      across: {
        scope: async () => ({ org: 'o', bots: [HELP, CAMPS] }),
        overview: async () => [],
        actionLog: async (_u: number, bots: ScopedBot[]) => {
          asked.push(bots.map((b) => b.id));
          return [];
        },
      },
    } as unknown as CopilotCoreDeps;
    const claims = { userId: 72, chatbotId: HELP.id } as never;
    const all = (await actionLogTool(deps, claims, {})) as any;
    expect(asked[0]).toEqual([HELP.id, CAMPS.id]);
    expect(all.bots.map((b: any) => b.open)).toEqual([
      `/assistants/${HELP.id}?section=history`,
      `/assistants/${CAMPS.id}?section=history`,
    ]);
    const other = (await actionLogTool(deps, claims, {
      bots: ['Disha First Step'],
    })) as any;
    expect(other.not_found).toBe(1);
    expect(other.entries).toEqual([]);
    expect(JSON.stringify(other)).not.toContain('Disha');
  });

  it('analyze keeps its receipt with the bot’s thread', async () => {
    const kept: Record<string, any>[] = [];
    const runtime: AnalyzeRuntime = {
      name: 'fake',
      image: 'fake:1',
      async run() {
        return {
          ok: true,
          error: null,
          log: '',
          ms: 3,
          numbers: { total: 2 },
          tables: [],
          charts: [],
        };
      },
    };
    const deps = {
      access: {
        assertMember: async () => ({
          chatbot: { id: HELP.id, createdBy: 72 },
        }),
      },
      sessions: {
        ensure: async () => ({ id: 'session-1' }),
        keepAnalysisReceipt: async (_id: string, r: Record<string, any>) => {
          kept.push(r);
        },
      },
      analyze: liveAnalyzeDeps({
        service: new AnalyzeService(runtime, 'secret'),
        datasets: {
          orgOf: async () => 'org',
          read: async () => [
            {
              name: 'conversations',
              columns: [{ key: 'person', kind: 'name' }],
              rows: [{ person: 'Asha Patil' }, { person: 'Ravi K' }],
            },
          ],
        },
        charts: new AnalysisChartStore(),
        uploads: new CopilotUploads(),
      } as never),
    } as unknown as CopilotCoreDeps;
    await analyzeTool(
      deps,
      { userId: 72, chatbotId: HELP.id } as never,
      { code: "out.number('total', len(df))" },
      'call-r',
    );
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({
      run_id: 'call-r',
      user_id: 72,
      code: "out.number('total', len(df))",
      inputs: [expect.objectContaining({ name: 'conversations', rows: 2 })],
      outputs: expect.objectContaining({ numbers: { total: 2 } }),
      ok: true,
    });
    // A receipt holds hashes and counts, never a person's name.
    expect(JSON.stringify(kept)).not.toContain('Asha');
  });
});
