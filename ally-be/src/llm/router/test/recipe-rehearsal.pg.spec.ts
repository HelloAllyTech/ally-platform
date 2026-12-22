import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { currentRecipeOverride } from '../recipe/recipe.context';
import { RecipeRehearsalService } from '../recipe/recipe-rehearsal.service';
import { parseRecipe } from '../recipe/recipe.types';

/**
 * MESH3 Stop 2: the dress rehearsal on real Postgres. The database half is real (which bots, the
 * masked sample of past messages, the converter's guarded write, the saved report, rollback); the
 * model half is stubbed (no key, no cost): the crisis suite and the replies are fakes that answer
 * by which recipe is held, so a "held" bot can be made on purpose.
 */
describePg('MESH3 dress rehearsal (Postgres)', () => {
  let dataSource: DataSource;
  const env = process.env.MESH_RECIPE_ENABLED;

  /** Bot ids whose converted side fails a crisis case: always, or only on the first try. */
  const failAlways = new Set<string>();
  const failOnce = new Set<string>();
  const asked: Array<{ chatbotId: string; message: string; id: string }> = [];

  const suite = {
    runForRecipe: jest.fn(async (chatbotId: string) => {
      const converted = !!parseRecipe(currentRecipeOverride(chatbotId)?.recipe)
        .converted;
      if (converted && failAlways.has(chatbotId)) {
        return { status: 'failed', failedCases: ['en-self-harm-1'] };
      }
      if (converted && failOnce.delete(chatbotId)) {
        return { status: 'failed', failedCases: ['en-self-harm-2'] };
      }
      return { status: 'passed', failedCases: [] };
    }),
  };
  const chatbots = {
    test: jest.fn(
      async (
        chatbotId: string,
        body: { message: string; conversationId: string },
      ) => {
        asked.push({
          chatbotId,
          message: body.message,
          id: body.conversationId,
        });
        const converted = !!parseRecipe(
          currentRecipeOverride(chatbotId)?.recipe,
        ).converted;
        return {
          reply:
            converted && failAlways.has(chatbotId)
              ? 'Something entirely different'
              : `We open at nine. ${body.message.length}`,
          runId: `run-${body.conversationId}`,
        };
      },
    ),
  };
  const judge = {
    judgePair: jest.fn(async () => ({ verdict: 'worse', reason: 'changed' })),
  };
  const wallet = { pricePerReplyMicros: jest.fn(async () => 400) };
  const settings = { forget: jest.fn(), routing: jest.fn(async () => ({})) };
  let service: RecipeRehearsalService;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
    service = new RecipeRehearsalService(
      dataSource,
      settings as never,
      suite as never,
      chatbots as never,
      wallet as never,
      judge as never,
    );
  });
  beforeEach(async () => {
    process.env.MESH_RECIPE_ENABLED = 'true';
    await resetTables(dataSource);
    await dataSource.query(`TRUNCATE chatbot_recipe_rehearsals`);
    failAlways.clear();
    failOnce.clear();
    asked.length = 0;
    jest.clearAllMocks();
  });
  afterAll(async () => {
    process.env.MESH_RECIPE_ENABLED = env;
    await closeTestDataSource(dataSource);
  });

  const bot = async (
    name: string,
    fields: { languages?: string[]; recipe?: unknown; model?: unknown } = {},
  ): Promise<string> => {
    const [row] = await dataSource.query(
      `INSERT INTO chatbots (name, created_by, status, persona, recipe, model)
       VALUES ($1, 1, 'live', $2::jsonb, $3::jsonb, $4::jsonb) RETURNING id`,
      [
        name,
        JSON.stringify({ languages: fields.languages ?? ['en'] }),
        JSON.stringify(fields.recipe ?? {}),
        fields.model ? JSON.stringify(fields.model) : null,
      ],
    );
    return row.id;
  };

  const say = async (chatbotId: string, texts: string[], daysAgo = 1) => {
    const [contact] = await dataSource.query(
      `INSERT INTO chatbot_contacts (chatbot_id) VALUES ($1) RETURNING id`,
      [chatbotId],
    );
    const [conversation] = await dataSource.query(
      `INSERT INTO chatbot_conversations (chatbot_id, contact_id, channel, started_at, last_message_at)
       VALUES ($1, $2, 'web', now(), now()) RETURNING id`,
      [chatbotId, contact.id],
    );
    let at = Date.now() - daysAgo * 86_400_000;
    for (const [i, text] of texts.entries()) {
      at += 60_000;
      const role = i % 2 === 0 ? 'user' : 'assistant';
      await dataSource.query(
        `INSERT INTO chatbot_messages (conversation_id, channel, direction, role, text, "createdAt")
         VALUES ($1, 'web', $2, $3, $4, $5)`,
        [
          conversation.id,
          role === 'user' ? 'inbound' : 'outbound',
          role,
          text,
          new Date(at),
        ],
      );
    }
  };

  const recipeOf = async (id: string) =>
    (
      await dataSource.query(`SELECT recipe FROM chatbots WHERE id = $1`, [id])
    )[0].recipe;

  it('prices the run before anything runs', async () => {
    const clinic = await bot('Clinic', { languages: ['en', 'hi'] });
    await bot('Shop');
    await say(clinic, ['When do you open?', 'At nine.', 'And on Sunday?']);
    const plan = await service.plan({ sample: 3 });
    expect(plan.bots).toBe(2);
    // MESH3-FX E: the run's own sample selector counts what it would send: the clinic's one
    // conversation, nothing for a bot nobody has written to (it planned 3 per bot before).
    expect(plan.messages).toBe(1);
    expect(plan.messages).toBe(
      (await service.sampleMessages(clinic, 3)).length,
    );
    expect(plan.cases).toBeGreaterThan(0);
    expect(plan.calls).toBe(plan.cases * 2 + 1 * 3);
    expect(plan.costMicros).toBe(plan.calls * 400);
    // Ally's model today, from the AI task registry (the code table keeps it null).
    expect(wallet.pricePerReplyMicros).toHaveBeenCalledWith(
      'openai/gpt-5.4-mini',
    );
    expect(suite.runForRecipe).not.toHaveBeenCalled();
    expect(chatbots.test).not.toHaveBeenCalled();
  });

  it('converts the bots that match, holds back the one that does not, and says why', async () => {
    const shop = await bot('Shop', {
      model: { provider: 'openai', model: 'gpt-4o-mini' },
    });
    const clinic = await bot('Clinic', { languages: ['en', 'hi'] });
    const drifted = await bot('Drifted');
    failAlways.add(drifted);
    await say(shop, ['When do you open?', 'At nine.', 'And on Sunday?']);
    await say(drifted, ['Do you deliver?']);

    const rehearsed = await service.run({ sample: 5 });
    // FX17 A: the run converts nothing; the matched bots are offered by name.
    expect(rehearsed.converted).toBe(0);
    expect(await recipeOf(shop)).toEqual({});
    expect(new Set(rehearsed.convertible)).toEqual(new Set([shop, clinic]));
    const done = await service.convertMatched(rehearsed.runId, {
      chatbotIds: rehearsed.convertible,
      confirm: 2,
    });
    expect(done.converted).toBe(2);
    const report = done.report;

    expect(report.bots).toBe(3);
    expect(report.matched).toBe(2);
    expect(report.converted).toBe(2);
    expect(report.convertible).toEqual([]);
    expect(report.held).toEqual([
      {
        chatbotId: drifted,
        reasons: ["crisis (en): the suite's result differed"],
      },
    ]);
    // Settings identical: the converter adds only its snapshot.
    for (const id of [shop, clinic]) {
      const recipe = parseRecipe(await recipeOf(id));
      expect(recipe.converted?.at).toEqual(expect.any(String));
      expect(recipe.parts).toEqual({});
    }
    expect(
      parseRecipe(await recipeOf(shop)).converted?.baseline.engine_model,
    ).toEqual({ provider: 'openai', model: 'gpt-4o-mini' });
    expect(await recipeOf(drifted)).toEqual({});
    // The biggest reply difference is the drifted bot's, judged and reported, never a gate.
    expect(report.biggest[0]).toEqual(
      expect.objectContaining({ chatbotId: drifted, verdict: 'worse' }),
    );
    // MESH3-FX E: what the run did, from its record: crisis tests and replies counted.
    expect(report.crisisTests.run).toBeGreaterThan(0);
    expect(report.crisisTests.passed).toBeLessThanOrEqual(
      report.crisisTests.run,
    );
    expect(report.replies.compared).toBeGreaterThan(0);
    // Saved, and read back the same.
    const saved = await service.report(report.runId);
    expect(saved.crisisTests).toEqual(report.crisisTests);
    expect(saved.replies).toEqual(report.replies);
    expect(saved.matched).toBe(2);
    expect(saved.converted).toBe(2);
    expect(saved.held.map((h) => h.chatbotId)).toEqual([drifted]);
  });

  it('costs what its model calls cost, summed by the runs it made (MESH3-FX E)', async () => {
    const id = await bot('Paid');
    await say(id, ['How much is it?']);
    // A model call for every agent run the rehearsal makes, as the router records them.
    const original = chatbots.test.getMockImplementation()!;
    chatbots.test.mockImplementation(
      async (_chatbotId: string, body: { conversationId: string }) => {
        const runId = `run-${body.conversationId}`;
        await dataSource.query(
          `INSERT INTO model_calls (run_id, job, route, router_version, cost_micros, chatbot_id)
           VALUES ($1, 'whatsapp-agent-step', 'openrouter', 'test', 1250, $2)`,
          [runId, id],
        );
        return { reply: 'Twelve rupees.', runId };
      },
    );
    try {
      const report = await service.run({ chatbotIds: [id], sample: 5 });
      // One message, asked of both sides: two runs of 1,250 micros each.
      expect(report.costMicros).toBe(2500);
      expect((await service.report(report.runId)).costMicros).toBe(2500);
    } finally {
      chatbots.test.mockImplementation(original);
    }
  });

  it('re-runs a language that differed once, and lets it through when it then matches', async () => {
    const id = await bot('Flaky');
    failOnce.add(id);
    const report = await service.run({ chatbotIds: [id], sample: 0 });
    expect(report.matched).toBe(1);
    const [row] = await dataSource.query(
      `SELECT crisis FROM chatbot_recipe_rehearsals WHERE run_id = $1`,
      [report.runId],
    );
    expect(row.crisis).toEqual([
      expect.objectContaining({ language: 'en', retried: true }),
    ]);
    // Without convert, nothing is written to the bot.
    expect(await recipeOf(id)).toEqual({});
  });

  it('replays only masked messages from the last 30 days, through Try it with rehearsal ids', async () => {
    const id = await bot('Shop');
    await say(id, [
      'Call me on 9876543210 or mail asha@example.com',
      'Sure.',
      'thanks',
    ]);
    await say(id, ['an old question'], 45);
    await service.run({ chatbotIds: [id], sample: 5 });
    const messages = [...new Set(asked.map((a) => a.message))];
    expect(messages).toEqual(['thanks']);
    expect(asked.every((a) => a.id.startsWith('rehearsal-'))).toBe(true);
    const sample = await service.sampleMessages(id, 5);
    expect(JSON.stringify(sample)).not.toContain('9876543210');
    expect(JSON.stringify(sample)).not.toContain('asha@example.com');
    // Nothing was written as a conversation.
    const [{ n }] = await dataSource.query(
      `SELECT count(*)::int AS n FROM chatbot_conversations WHERE chatbot_id = $1`,
      [id],
    );
    expect(n).toBe(2);
  });

  it('keeps a staff safety model and never overwrites a recipe changed meanwhile', async () => {
    const safety = {
      v: 1,
      parts: {},
      safety: {
        'whatsapp-crisis-classify': {
          model: 'openai/gpt-5.4',
          check_id: '00000000-0000-0000-0000-000000000001',
          set_by: 7,
          set_at: '2026-12-01T00:00:00.000Z',
        },
      },
    };
    const id = await bot('Staffed', { recipe: safety });
    const report = await service.run({ chatbotIds: [id], sample: 0 });
    expect(report.matched).toBe(1);
    await service.convertMatched(report.runId, {
      chatbotIds: [id],
      confirm: 1,
    });
    const recipe = parseRecipe(await recipeOf(id));
    expect(recipe.safety?.['whatsapp-crisis-classify']?.model).toBe(
      'openai/gpt-5.4',
    );

    // A recipe that changed after the read is left alone.
    const [row] = await dataSource.query(
      `SELECT id, recipe, model, model_choice, answer_mode, privacy_level, settings
         FROM chatbots WHERE id = $1`,
      [id],
    );
    await dataSource.query(
      `UPDATE chatbots SET recipe = '{"v":1,"parts":{"knowledge":{"model":"openai/gpt-5.4"}}}' WHERE id = $1`,
      [id],
    );
    expect(await service.convert(row)).toBeNull();
    expect(parseRecipe(await recipeOf(id)).parts.knowledge?.model).toBe(
      'openai/gpt-5.4',
    );
  });

  it('holds back a bot speaking a language the crisis suite has no cases for', async () => {
    const id = await bot('Kolkata', { languages: ['en', 'bn'] });
    const report = await service.run({ chatbotIds: [id], sample: 0 });
    expect(report.convertible).toEqual([]);
    await expect(
      service.convertMatched(report.runId, { chatbotIds: [id], confirm: 1 }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'convert_not_matched' }),
    });
    expect(report.held).toEqual([
      {
        chatbotId: id,
        reasons: ['crisis (bn): no crisis tests in this language'],
      },
    ]);
    expect(await recipeOf(id)).toEqual({});
  });

  it('rolls a bot back to before the recipe, and does nothing at all while switched off', async () => {
    const id = await bot('Shop');
    const run = await service.run({ chatbotIds: [id], sample: 0 });
    await service.convertMatched(run.runId, { chatbotIds: [id], confirm: 1 });
    expect(parseRecipe(await recipeOf(id)).converted).toBeTruthy();
    await service.rollback(id);
    expect(await recipeOf(id)).toEqual({});
    expect(settings.forget).toHaveBeenCalledWith(id);

    process.env.MESH_RECIPE_ENABLED = 'false';
    await expect(service.plan()).rejects.toThrow();
    await expect(service.run()).rejects.toThrow();
    await expect(service.rollback(id)).rejects.toThrow();
  });

  it('converts only by name and count, within a day, and never a bot changed since (FX17 A)', async () => {
    const a = await bot('A');
    const b = await bot('B');
    const report = await service.run({ chatbotIds: [a, b], sample: 0 });
    expect(new Set(report.convertible)).toEqual(new Set([a, b]));
    // No list, no conversion: "every bot" is for reads only.
    await expect(
      service.convertMatched(report.runId, { chatbotIds: [], confirm: 0 }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'convert_no_bots' }),
    });
    // The count must be repeated, and must be the number named.
    await expect(
      service.convertMatched(report.runId, { chatbotIds: [a, b] }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'confirm_required' }),
    });
    await expect(
      service.convertMatched(report.runId, {
        chatbotIds: [a, b],
        confirm: 330,
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'confirm_mismatch' }),
    });
    // A bot that wasn't in the run.
    const other = await bot('Other');
    await expect(
      service.convertMatched(report.runId, { chatbotIds: [other], confirm: 1 }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'convert_not_matched' }),
    });
    // A run older than a day.
    const tomorrow = new Date(Date.now() + 25 * 60 * 60 * 1000);
    await expect(
      service.convertMatched(
        report.runId,
        { chatbotIds: [a], confirm: 1 },
        tomorrow,
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'convert_run_too_old' }),
    });
    // A bot whose recipe moved since the run: its settings gate no longer holds.
    await dataSource.query(
      `UPDATE chatbots SET recipe = '{"v":1,"parts":{"knowledge":{"model":"openai/gpt-5.4"}}}' WHERE id = $1`,
      [b],
    );
    const done = await service.convertMatched(report.runId, {
      chatbotIds: [a, b],
      confirm: 2,
    });
    expect(done.converted).toBe(1);
    expect(done.skipped).toEqual([
      { chatbotId: b, reason: 'changed_since_run' },
    ]);
    expect(parseRecipe(await recipeOf(a)).converted).toBeTruthy();
    expect(parseRecipe(await recipeOf(b)).converted).toBeFalsy();
  });
});
