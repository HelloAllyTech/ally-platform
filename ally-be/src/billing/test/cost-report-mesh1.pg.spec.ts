import { DataSource } from 'typeorm';
import { ModelCall } from 'src/llm/entity/model-call.entity';
import { ModelCallService } from 'src/llm/service/model-call.service';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { CostReportService } from '../service/cost-report.service';

/** MESH1: the Costs page's Good Bots lines (price rows come from the migrations' seed). */
describePg('MESH1 Costs page (Postgres)', () => {
  let dataSource: DataSource;
  let reports: CostReportService;
  const period = {
    from: new Date('2026-12-01T00:00:00Z'),
    to: new Date('2026-12-02T00:00:00Z'),
  };
  const at = new Date('2026-12-01T10:00:00Z');

  beforeAll(async () => {
    dataSource = await openTestDataSource([ModelCall]);
    reports = new CostReportService(dataSource);
  });
  beforeEach(async () => {
    await dataSource.query(`TRUNCATE model_calls`);
    await dataSource.query(`DELETE FROM llm_usage WHERE env = 'mesh1-test'`);
  });
  afterAll(async () => {
    await dataSource.query(`DELETE FROM llm_usage WHERE env = 'mesh1-test'`);
    await closeTestDataSource(dataSource);
  });

  const usage = (metadata: Record<string, unknown>) =>
    dataSource.query(
      `INSERT INTO llm_usage ("occurredAt", provider, model, task, "promptTokens", "completionTokens",
         "totalTokens", env, metadata, service, unit)
       VALUES ($1, 'openai', 'gpt-5.4-mini', 'unknown', 1000000, 0, 1000000, 'mesh1-test', $2, 'llm', 'tokens')`,
      [at, JSON.stringify(metadata)],
    );

  it('counts in-process Good Bots calls on their own line, not as Other Ally products', async () => {
    const before = await reports.otherProducts(period);
    await usage({ aiTaskId: 'output-screen' });
    await usage({ aiTaskId: 'whatsapp-campaign-draft' });
    await usage({ aiTaskId: 'track-quiz-grading' });

    expect(await reports.goodBotsInProcess(period)).toBeCloseTo(1.5, 6);
    expect((await reports.otherProducts(period)) - before).toBeCloseTo(0.75, 6);
  });

  it('splits the model-call log by job, provider, privacy and route', async () => {
    const calls = new ModelCallService(dataSource);
    const row = (fields: Record<string, unknown>) =>
      calls.record({
        job: 'whatsapp-agent-step',
        route: 'openrouter',
        privacyLevel: 'strict',
        providerServed: 'Azure',
        modelServed: 'gpt-5.4-mini',
        ok: true,
        latencyMs: 1000,
        costUsd: 0.001,
        occurredAt: at,
        ...fields,
      } as any);
    await row({});
    await row({ latencyMs: 3000 });
    await row({ ok: false, errorCode: '503_no_provider', costUsd: null });
    await row({
      route: 'direct',
      privacyLevel: 'standard',
      providerServed: 'openai',
      job: 'whatsapp-crisis-classify',
    });

    const byRoute = await reports.modelCalls('route', period);
    expect(byRoute).toEqual([
      expect.objectContaining({
        key: 'openrouter',
        cost: 0.002,
        calls: 3,
        failed: 1,
        p50Ms: 2000,
      }),
      expect.objectContaining({ key: 'direct', calls: 1, failed: 0 }),
    ]);
    expect(
      (await reports.modelCalls('privacy', period)).map((r) => r.key),
    ).toEqual(['strict', 'standard']);
    expect((await reports.modelCalls('job', period)).map((r) => r.key)).toEqual(
      ['whatsapp-agent-step', 'whatsapp-crisis-classify'],
    );
  });
});
