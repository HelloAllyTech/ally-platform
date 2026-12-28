import { DataSource } from 'typeorm';
import { ModelCall } from 'src/llm/entity/model-call.entity';
import { ModelCallService } from 'src/llm/service/model-call.service';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
} from 'src/whatsapp/shared-store/test/shared-store.pg';

/**
 * MESH1: the migration's triggers (privacy follows the safety pack; the model
 * lever writes the per-bot model choice) and the call log, on real Postgres.
 */
describePg('MESH1 privacy level, model choice and call log (Postgres)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await openTestDataSource([ModelCall]);
  });
  beforeEach(async () => {
    await resetTables(dataSource);
    await dataSource.query(`TRUNCATE model_calls`);
  });
  afterAll(() => closeTestDataSource(dataSource));

  const bot = async (
    fields: { pack?: string | null; model?: unknown } = {},
  ) => {
    const [row] = await dataSource.query(
      `INSERT INTO chatbots (name, created_by, status, safety_pack, model)
       VALUES ('Bot', 1, 'live', $1, $2) RETURNING id, privacy_level, model_choice`,
      [fields.pack ?? null, fields.model ? JSON.stringify(fields.model) : null],
    );
    return row;
  };
  const read = async (id: string) =>
    (
      await dataSource.query(
        `SELECT privacy_level, model_choice FROM chatbots WHERE id = $1`,
        [id],
      )
    )[0];

  it('starts sensitive packs at Strict and the rest at Standard', async () => {
    for (const pack of [
      'mental_health',
      'minors',
      'medical',
      'pharmacy',
      'care_team_internal',
    ]) {
      expect((await bot({ pack })).privacy_level).toBe('strict');
    }
    expect((await bot({ pack: 'standard' })).privacy_level).toBe('standard');
    expect((await bot()).privacy_level).toBe('standard');
  });

  it('moves a default level with the pack, and never a level set by hand', async () => {
    const moved = await bot({ pack: 'standard' });
    await dataSource.query(
      `UPDATE chatbots SET safety_pack = 'mental_health' WHERE id = $1`,
      [moved.id],
    );
    expect((await read(moved.id)).privacy_level).toBe('strict');

    const kept = await bot({ pack: 'standard' });
    await dataSource.query(
      `UPDATE chatbots SET privacy_level = 'open' WHERE id = $1`,
      [kept.id],
    );
    await dataSource.query(
      `UPDATE chatbots SET safety_pack = 'mental_health' WHERE id = $1`,
      [kept.id],
    );
    expect((await read(kept.id)).privacy_level).toBe('open');
  });

  it('refuses an unknown level', async () => {
    const row = await bot();
    await expect(
      dataSource.query(
        `UPDATE chatbots SET privacy_level = 'loose' WHERE id = $1`,
        [row.id],
      ),
    ).rejects.toThrow();
  });

  it('turns the "higher quality" model into Choose my own for the answer job only', async () => {
    const row = await bot({ model: { provider: 'openai', model: 'gpt-5.4' } });
    expect(row.model_choice).toEqual({
      mode: 'own',
      jobs: { 'whatsapp-agent-step': 'openai/gpt-5.4' },
    });

    await dataSource.query(
      `UPDATE chatbots SET model_choice = jsonb_set(model_choice, '{jobs,chatbot-memory-check}', '"openai/gpt-5.4-mini"') WHERE id = $1`,
      [row.id],
    );
    await dataSource.query(`UPDATE chatbots SET model = $2 WHERE id = $1`, [
      row.id,
      JSON.stringify({
        provider: 'anthropic',
        model: 'claude-sonnet-5-5-20260101',
      }),
    ]);
    expect((await read(row.id)).model_choice).toEqual({
      mode: 'own',
      jobs: {
        'whatsapp-agent-step': 'anthropic/claude-sonnet-5.5',
        'chatbot-memory-check': 'openai/gpt-5.4-mini',
      },
    });

    await dataSource.query(`UPDATE chatbots SET model = NULL WHERE id = $1`, [
      row.id,
    ]);
    expect((await read(row.id)).model_choice).toEqual({
      mode: 'own',
      jobs: { 'chatbot-memory-check': 'openai/gpt-5.4-mini' },
    });
  });

  it('leaves a bot with no model lever on Standard', async () => {
    expect((await bot()).model_choice).toEqual({ mode: 'standard' });
  });

  it('writes a call-log row with no text, and purges rows past retention', async () => {
    const service = new ModelCallService(dataSource);
    const row = await bot({ pack: 'mental_health' });
    await service.record({
      job: 'whatsapp-agent-step',
      route: 'openrouter',
      privacyLevel: 'strict',
      chatbotId: row.id,
      accountId: 1,
      modelServed: 'gpt-5.4-mini',
      providerServed: 'Azure',
      inputTokens: 100,
      outputTokens: 10,
      costUsd: 0.0001,
      latencyMs: 812,
      ok: true,
      botLanguage: 'mr',
    });
    await service.record({
      job: 'whatsapp-agent-step',
      route: 'direct',
      ok: true,
      occurredAt: new Date(Date.now() - 400 * 24 * 3600 * 1000),
    });
    const rows = await dataSource.query(
      `SELECT job, route, privacy_level, provider_served, cost_micros, ok, bot_language FROM model_calls ORDER BY occurred_at DESC`,
    );
    expect(rows[0]).toEqual({
      job: 'whatsapp-agent-step',
      route: 'openrouter',
      privacy_level: 'strict',
      provider_served: 'Azure',
      cost_micros: '100.000', // FX21 TA-29: numeric(20,3)
      ok: true,
      bot_language: 'mr',
    });
    expect(await service.purgeExpired()).toBe(1);
    expect(
      (await dataSource.query(`SELECT count(*)::int AS n FROM model_calls`))[0]
        .n,
    ).toBe(1);
  });
});
