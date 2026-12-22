import { HelperRunnerService } from '../helpers/helper-runner.service';
import { HELPER_DEFINITIONS } from '../helpers/helper-definitions';
import { runLimits } from '../../llm/router/recipe/recipe-resolve';
import { parseRecipe } from '../../llm/router/recipe/recipe.types';
import { patchRecipe } from '../../llm/router/recipe/recipe-patch';

const ON = {
  MESH_SHELF_ENABLED: 'true',
  MESH_RECIPE_ENABLED: 'true',
  MESH_HELPERS_ENABLED: 'true',
};

function runner(answers: Record<string, string | (() => Promise<never>)>) {
  const complete = jest.fn(async ({ taskId }: { taskId: string }) => {
    const a = answers[taskId];
    if (typeof a === 'function') return a();
    return { text: JSON.stringify({ reply: a }), stopReason: 'end' };
  });
  const service = new HelperRunnerService(
    {
      getPromptByCode: async () => '{{reply}} {{language}} {{tone}} {{names}}',
    } as never,
    { complete } as never,
  );
  return { service, complete };
}

const input = {
  chatbotId: 'bot-1',
  reply: 'The fee is ₹1,200. Call Asha Trust on 98765 43210.',
  language: 'hi',
  replyLanguage: 'en',
  tone: 'warm',
  names: ['Asha Trust'],
};

describe('MESH5 after-draft helpers', () => {
  const before = { ...process.env };
  beforeEach(() => Object.assign(process.env, ON));
  afterEach(() => {
    process.env = { ...before };
  });

  it('does nothing while the helpers switch is off', async () => {
    process.env.MESH_HELPERS_ENABLED = 'false';
    const { service, complete } = runner({});
    const out = await service.afterDraft({
      ...input,
      helpers: ['translate', 'tone'],
    });
    expect(out).toEqual({ reply: input.reply, runs: [] });
    expect(complete).not.toHaveBeenCalled();
    expect(service.holdsDraft(['translate'])).toBe(false);
  });

  it('translates, then polishes, keeping every fact', async () => {
    const hi = 'फ़ीस ₹१२०० है। Asha Trust को ९८७६५ ४३२१० पर कॉल करें।';
    const warm = 'फ़ीस बस ₹१२०० है। Asha Trust को ९८७६५ ४३२१० पर कॉल करें।';
    const { service, complete } = runner({
      'helper-translate': hi,
      'helper-tone': warm,
    });
    const out = await service.afterDraft({
      ...input,
      helpers: ['tone', 'translate'],
    });
    expect(complete.mock.calls.map((c) => c[0].taskId)).toEqual([
      'helper-translate',
      'helper-tone',
    ]);
    expect(out.reply).toBe(warm);
    expect(out.runs.map((r) => r.outcome)).toEqual(['changed', 'changed']);
    expect(service.holdsDraft(['translate'])).toBe(true);
    expect(service.holdsDraft(['summarise'])).toBe(false);
  });

  it('keeps the reply when a rewrite changes a number or drops a name', async () => {
    const { service } = runner({
      'helper-translate':
        'फ़ीस ₹१५०० है। आशा ट्रस्ट को ९८७६५ ४३२१० पर कॉल करें।',
    });
    const out = await service.afterDraft({ ...input, helpers: ['translate'] });
    expect(out.reply).toBe(input.reply);
    expect(out.runs).toEqual([
      expect.objectContaining({
        helper: 'translate',
        outcome: 'kept_draft',
        reason: 'guard',
      }),
    ]);
  });

  it('a helper past its budget is skipped and the reply still goes', async () => {
    jest.useFakeTimers();
    const { service } = runner({
      'helper-tone': () => new Promise<never>(() => undefined),
    });
    const pending = service.afterDraft({
      ...input,
      language: 'en',
      helpers: ['tone'],
    });
    await jest.advanceTimersByTimeAsync(HELPER_DEFINITIONS.tone.budgetMs + 10);
    const out = await pending;
    jest.useRealTimers();
    expect(out.reply).toBe(input.reply);
    expect(out.runs[0]).toMatchObject({
      outcome: 'kept_draft',
      reason: 'timeout',
    });
  });

  it('skips the translator when the reply is already in the person’s language', async () => {
    const { service, complete } = runner({});
    const out = await service.afterDraft({
      ...input,
      language: 'en',
      helpers: ['translate'],
    });
    expect(complete).not.toHaveBeenCalled();
    expect(out.runs[0]).toMatchObject({
      outcome: 'skipped',
      reason: 'same_language',
    });
  });
});

describe('MESH5 helpers in the recipe', () => {
  it('keeps only known helpers, once, in the fixed order', () => {
    expect(
      parseRecipe({
        parts: {},
        helpers: ['tone', 'bogus', 'translate', 'tone'],
      }).helpers,
    ).toEqual(['translate', 'tone']);
  });

  it('a model edit keeps the helpers; naming the list replaces it', () => {
    const current = { parts: {}, helpers: ['tone'] };
    expect(patchRecipe(current, { bot: { time_s: 20 } }).helpers).toEqual([
      'tone',
    ]);
    expect(
      patchRecipe(current, { helpers: ['translate', 'tone'] }).helpers,
    ).toEqual(['translate', 'tone']);
    expect(patchRecipe(current, { helpers: null }).helpers).toBeUndefined();
  });

  it('after-draft helpers take their seconds from the reply time limit', () => {
    expect(
      runLimits(parseRecipe({ parts: {}, helpers: ['translate', 'tone'] }), 38),
    ).toEqual({
      reply_time_s: 29,
    });
    expect(
      runLimits(
        parseRecipe({ parts: {}, bot: { time_s: 10 }, helpers: ['tone'] }),
        45,
      ),
    ).toEqual({
      reply_time_s: 8,
    });
    expect(
      runLimits(parseRecipe({ parts: {}, helpers: ['summarise'] }), 38),
    ).toBeNull();
  });
});
