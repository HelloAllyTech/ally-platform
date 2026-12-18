import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { ALL, WisdomService } from '../wisdom.service';

/** MESH5 §2e on a real database: the nightly scores, the rule, proposals and decisions. */
describePg('MESH5 model wisdom (Postgres)', () => {
  let dataSource: DataSource;
  let bot: string;
  let current: Record<string, string>;
  const setJobModels = jest.fn(
    async (job: string, models: { model?: string | null }) => {
      current[job] = models.model ?? 'code/default';
      return { id: job, model: current[job] };
    },
  );
  const config = {
    table: async () =>
      Object.entries(current).map(([id, model]) => ({ id, model })),
    setJobModels,
  };
  let wisdom: WisdomService;

  beforeAll(async () => {
    dataSource = await openTestDataSource([]);
    wisdom = new WisdomService(dataSource, config as never);
  });
  beforeEach(async () => {
    await resetTables(dataSource);
    await dataSource.query(
      `TRUNCATE model_calls, model_wisdom_scores, model_wisdom_proposals, model_wisdom_decisions,
                model_router_default_history, model_public_benchmarks, model_bench_runs`,
    );
    bot = await seedChatbot(dataSource);
    current = { 'whatsapp-answer': 'openai/gpt-4.1' };
    setJobModels.mockClear();
  });
  afterAll(() => closeTestDataSource(dataSource));

  const NOW = new Date('2026-12-18T03:00:00.000Z');

  async function calls(
    n: number,
    row: {
      job?: string;
      model: string;
      accounts?: number;
      judge?: number | null;
      test?: number | null;
      cost?: number;
      bench?: string | null;
      language?: string;
      privacy?: string;
    },
  ) {
    await dataSource.query(
      `INSERT INTO model_calls (occurred_at, account_id, chatbot_id, job, model_requested, model_served,
                                privacy_level, bot_language, route, router_version, ok, latency_ms, cost_micros, judge_score,
                                test_score, bench_run_id, asked_again, thumbs)
       SELECT '2026-12-17T10:00:00Z'::timestamptz, (g % $2) + 1, $3, $4, $5, $5, $6, $7, 'direct', 'v1', true,
              800 + g, $8, $9, $10, $11, g % 10 = 0, CASE WHEN g % 50 = 0 THEN 'up' END
         FROM generate_series(1, $1) g`,
      [
        n,
        row.accounts ?? 1,
        bot,
        row.job ?? 'whatsapp-answer',
        row.model,
        row.privacy ?? 'standard',
        row.language ?? 'en',
        row.cost ?? 1000,
        row.judge === undefined ? 0.8 : row.judge,
        row.test ?? null,
        row.bench ?? null,
      ],
    );
  }

  async function benchRun() {
    const [run] = await dataSource.query(
      `INSERT INTO model_bench_runs (status, chatbot_id, config, estimate, created_by)
       VALUES ('done', $1, '{}'::jsonb, '{}'::jsonb, 1) RETURNING id`,
      [bot],
    );
    return run.id as string;
  }

  it('writes scores only: counts, averages, how many accounts; never text or which account', async () => {
    await calls(30, { model: 'openai/gpt-4.1', accounts: 3, language: 'hi' });
    await calls(10, { model: 'openai/gpt-4.1', accounts: 2, language: 'en' });
    await wisdom.nightly(NOW);
    const columns: Array<{ column_name: string }> = await dataSource.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'model_wisdom_scores'`,
    );
    const names = columns.map((c) => c.column_name);
    for (const banned of [
      'account_id',
      'chatbot_id',
      'conversation_id',
      'message_id',
      'text',
      'prompt',
      'reply',
    ]) {
      expect(names).not.toContain(banned);
    }
    const rows: any[] = await dataSource.query(
      `SELECT * FROM model_wisdom_scores WHERE source = 'live' ORDER BY language`,
    );
    const all = rows.find((r) => r.language === ALL && r.privacy_level === ALL);
    expect(all.replies).toBe(40);
    expect(all.accounts).toBe(3);
    expect(Number(all.quality)).toBeCloseTo(0.8);
    expect(rows.find((r) => r.language === 'hi').replies).toBe(30);
    expect(String(all.day).length).toBeGreaterThan(0);
  });

  it('never scores crisis, safety or grader jobs', async () => {
    for (const job of [
      'whatsapp-crisis-classify',
      'apply-safety-judge',
      'model-call-judge',
    ]) {
      await calls(600, { job, model: 'openai/gpt-4.1', accounts: 6 });
    }
    await wisdom.nightly(NOW);
    const [{ n }] = await dataSource.query(
      `SELECT count(*)::int AS n FROM model_wisdom_scores`,
    );
    expect(n).toBe(0);
  });

  it('below the rule staff see counts and no numbers', async () => {
    await calls(499, { model: 'openai/gpt-4.1', accounts: 6 });
    await wisdom.nightly(NOW);
    const view = await wisdom.overview();
    const all = view.scores.find(
      (s) => s.source === 'live' && s.language === ALL,
    )!;
    expect(all.enough).toBe(false);
    expect(all.replies).toBe(499);
    expect(all.quality).toBeNull();
    expect(all.costPerReplyMicros).toBeNull();
  });

  it('proposes a cheaper model only on Ally’s own evidence, and counts bots on Standard', async () => {
    await calls(600, { model: 'openai/gpt-4.1', accounts: 6, cost: 2000 });
    await calls(600, {
      model: 'google/gemini-2.5-flash',
      accounts: 6,
      cost: 500,
      judge: 0.81,
    });
    // A bot with its own model for the job is not counted.
    await dataSource.query(
      `INSERT INTO chatbots (name, created_by, status, model_choice)
       VALUES ('Own', 1, 'live', '{"mode":"own","jobs":{"whatsapp-answer":"anthropic/claude-x"}}'::jsonb)`,
    );
    const ran = await wisdom.nightly(NOW);
    expect(ran.proposed).toBe(1);
    const [p] = await wisdom.proposals();
    expect(p).toMatchObject({
      job: 'whatsapp-answer',
      fromModel: 'openai/gpt-4.1',
      toModel: 'google/gemini-2.5-flash',
      why: 'cheaper',
      status: 'open',
      bots: 1,
    });
    expect(p.evidence.every((e) => e.source === 'live')).toBe(true);
    // Not proposed again while open.
    expect((await wisdom.nightly(NOW)).proposed).toBe(0);
  });

  it('a public benchmark alone never makes a proposal', async () => {
    await wisdom.addBenchmark(
      {
        name: 'Some leaderboard',
        onDate: '2026-12-01',
        model: 'google/gemini-2.5-flash',
        jobType: 'answers',
        score: 0.99,
        link: 'https://example.org/board',
      },
      7,
    );
    expect((await wisdom.nightly(NOW)).proposed).toBe(0);
    const [b] = await wisdom.benchmarks();
    expect(b).toMatchObject({ name: 'Some leaderboard', onDate: '2026-12-01' });
  });

  it('bench rows score each model that served, from finished runs', async () => {
    const run = await benchRun();
    await calls(25, {
      model: 'openai/gpt-4.1',
      judge: null,
      test: 0.7,
      bench: run,
      cost: 2000,
    });
    await calls(25, {
      model: 'google/gemini-2.5-flash',
      judge: null,
      test: 0.9,
      bench: run,
      cost: 1500,
    });
    const ran = await wisdom.nightly(NOW);
    expect(ran.bench).toBeGreaterThan(0);
    const [p] = await wisdom.proposals();
    expect(p).toMatchObject({
      why: 'better',
      toModel: 'google/gemini-2.5-flash',
    });
    expect(p.evidence.every((e) => e.source === 'bench')).toBe(true);
  });

  it('approve changes the default with a history row; rollback restores it; both are kept', async () => {
    await calls(600, { model: 'openai/gpt-4.1', accounts: 6, cost: 2000 });
    await calls(600, {
      model: 'google/gemini-2.5-flash',
      accounts: 6,
      cost: 500,
    });
    await wisdom.nightly(NOW);
    const [p] = await wisdom.proposals();
    // The setter writes the history row; here the fake stands in, so write it as it would.
    setJobModels.mockImplementationOnce(async (job, models) => {
      await dataSource.query(
        `INSERT INTO model_router_default_history (job, before_model, after_model, why, proposal_id, by_user_id)
         VALUES ($1, NULL, $2, 'proposal', $3, 9)`,
        [job, models.model, p.id],
      );
      current[job] = models.model!;
      return { id: job, model: current[job] };
    });
    const approved = await wisdom.approve(p.id, 9, 'Cheaper, same quality');
    expect(approved.status).toBe('approved');
    expect(setJobModels).toHaveBeenLastCalledWith(
      'whatsapp-answer',
      { model: 'google/gemini-2.5-flash' },
      9,
      { why: 'proposal', proposalId: p.id },
    );
    await expect(wisdom.approve(p.id, 9)).rejects.toMatchObject({
      response: { errorCode: 'proposal_decided' },
    });
    const back = await wisdom.rollback(p.id, 9);
    expect(back.status).toBe('rolled_back');
    // Before was the code default (null): the setter gets null back.
    expect(setJobModels).toHaveBeenLastCalledWith(
      'whatsapp-answer',
      { model: null },
      9,
      { why: 'rollback', proposalId: p.id },
    );
    expect(back.decisions.map((d) => d.action)).toEqual([
      'approve',
      'rollback',
    ]);
  });

  it('refuses a stale approval when the default changed since', async () => {
    await calls(600, { model: 'openai/gpt-4.1', accounts: 6, cost: 2000 });
    await calls(600, {
      model: 'google/gemini-2.5-flash',
      accounts: 6,
      cost: 500,
    });
    await wisdom.nightly(NOW);
    const [p] = await wisdom.proposals();
    current['whatsapp-answer'] = 'anthropic/claude-other';
    await expect(wisdom.approve(p.id, 9)).rejects.toMatchObject({
      response: { errorCode: 'proposal_stale' },
    });
    expect(setJobModels).not.toHaveBeenCalled();
  });

  it('snooze hides it until the date, then it opens again; reject keeps it quiet', async () => {
    await calls(600, { model: 'openai/gpt-4.1', accounts: 6, cost: 2000 });
    await calls(600, {
      model: 'google/gemini-2.5-flash',
      accounts: 6,
      cost: 500,
    });
    await wisdom.nightly(NOW);
    const [p] = await wisdom.proposals();
    const snoozed = await wisdom.snooze(p.id, 9, 3);
    expect(snoozed.status).toBe('snoozed');
    await dataSource.query(
      `UPDATE model_wisdom_proposals SET snoozed_until = now() - interval '1 minute'`,
    );
    await wisdom.nightly(NOW);
    const [woke] = await wisdom.proposals();
    expect(woke.status).toBe('open');
    await wisdom.reject(woke.id, 9, 'Not now');
    expect((await wisdom.nightly(NOW)).proposed).toBe(0);
  });
});
