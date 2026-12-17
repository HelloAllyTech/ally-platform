import * as fs from 'fs';
import * as path from 'path';
import { ModelBenchService } from '../bench/model-bench.service';
import { FAILED_CALL_SQL, LIVE_CALL_SQL } from '../model-call-sql';
import { ModelRouterAdminController } from '../model-router-admin.controller';
import { ModelRouterCheckService } from '../model-router-check.service';

/**
 * RO1 F (M12-4, M12-5): Live and the hourly "job failing" alert counted test bench calls (531
 * crisis-describe calls in an hour), a crisis hedge's cancelled loser counted as a failure, Live
 * mixed routes in one row, and bench calls carried per-route ids that matched no run.
 */
const SRC = path.resolve(__dirname, '../../..');

const filesUnder = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory())
      return ['test', 'migrations', 'node_modules'].includes(entry.name)
        ? []
        : filesUnder(full);
    return /\.ts$/.test(entry.name) && !/\.spec\.ts$/.test(entry.name)
      ? [full]
      : [];
  });

describe('Live and the bench’s records (RO1 F)', () => {
  it('counts failures over the call log only through the one rule', () => {
    const offenders = filesUnder(SRC)
      .filter((file) => !file.endsWith('model-call-sql.ts'))
      .filter((file) => {
        const text = fs.readFileSync(file, 'utf8');
        return /model_calls/.test(text) && /WHERE NOT ok\b/.test(text);
      })
      .map((file) => path.relative(SRC, file));
    expect(offenders).toEqual([]);
    expect(FAILED_CALL_SQL).toMatch(/'cancelled'/);
  });

  it('Live reads live traffic only, one row per job and route', async () => {
    const sql: string[] = [];
    const controller = new ModelRouterAdminController(
      {} as any,
      {} as any,
      {} as any,
      {
        query: jest.fn(async (q: string) => {
          sql.push(q);
          return q.includes('GROUP BY job, route')
            ? [
                {
                  job: 'whatsapp-agent-step',
                  route: 'openrouter',
                  calls: 3,
                  failed: 0,
                  cost_micros: '0',
                },
                {
                  job: 'whatsapp-agent-step',
                  route: 'direct',
                  calls: 5,
                  failed: 0,
                  cost_micros: '0',
                },
              ]
            : [];
        }),
      } as any,
    );
    const live = await controller.live('1h');
    expect(sql).toHaveLength(2);
    for (const q of sql) {
      expect(q).toContain(LIVE_CALL_SQL);
      expect(q).toContain(FAILED_CALL_SQL);
    }
    expect(sql[0]).toMatch(/GROUP BY job, route/);
    expect(live.jobs.map((j: any) => [j.job, j.route])).toEqual([
      ['whatsapp-agent-step', 'openrouter'],
      ['whatsapp-agent-step', 'direct'],
    ]);
  });

  it('the hourly "job failing" alert leaves bench calls and hedge losers out', async () => {
    const query = jest.fn(async () => []);
    const check = new ModelRouterCheckService(
      { query } as any,
      {} as any,
      { emit: jest.fn() } as any,
    );
    await check.checkFailures();
    const [q] = query.mock.calls[0] as unknown as [string];
    expect(q).toContain(LIVE_CALL_SQL);
    expect(q).toContain(FAILED_CALL_SQL);
  });

  it('reads a run’s calls by the run id, each route by when it started', async () => {
    const query = jest.fn<Promise<unknown[]>, [string, unknown[]]>(async () => [
      {
        candidate: 'direct',
        job: 'j',
        calls: 2,
        failed: 0,
        fallbacks: 0,
        rescues: 0,
        cost_micros: '10',
      },
      {
        candidate: 'openrouter-strict',
        job: 'j',
        calls: 3,
        failed: 1,
        fallbacks: 1,
        rescues: 0,
        cost_micros: '30',
      },
    ]);
    const bench = new ModelBenchService({ query } as any, {} as any, {} as any);
    const run = '11111111-1111-4111-8111-111111111111';
    const rows = await (bench as any).jobRows({
      direct: { benchRunId: run, from: '2026-12-17T10:00:00.000Z' },
      'openrouter-strict': {
        benchRunId: run,
        from: '2026-12-17T10:05:00.000Z',
      },
    });
    const [sql, params] = query.mock.calls[0];
    expect(params[0]).toEqual([run]);
    // The later route first: a call belongs to the last route that started before it.
    expect(params.slice(1)).toEqual([
      '2026-12-17T10:05:00.000Z',
      'openrouter-strict',
      '2026-12-17T10:00:00.000Z',
      'direct',
    ]);
    expect(sql).toContain(FAILED_CALL_SQL);
    expect(rows.map((r: any) => [r.candidate, r.calls])).toEqual([
      ['direct', 2],
      ['openrouter-strict', 3],
    ]);
  });

  it('still reads a run from before, whose routes had their own ids', async () => {
    const query = jest.fn(async () => []);
    const bench = new ModelBenchService({ query } as any, {} as any, {} as any);
    await (bench as any).jobRows({
      direct: { benchRunId: '11111111-1111-4111-8111-111111111111' },
      'openrouter-strict': {
        benchRunId: '22222222-2222-4222-8222-222222222222',
      },
    });
    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toMatch(/WHEN bench_run_id = \$2::uuid/);
    expect(params[0]).toHaveLength(2);
  });
});
