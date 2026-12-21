import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';
import { ConfirmRequired } from '../service/config-registry.service';
import { configField } from '../config/config-fields';
import { GROUPED_TOOL_NAMES } from '../config/grouped-tools';
import { ACTION_TOOLS } from '../service/assistant-copilot-actions.service';
import { levelOf, TOOL_REGISTRY } from '../config/tool-registry';
import {
  countVerdicts,
  sampleSize,
  statesAFigure,
  testGate,
} from '../models/copilot-models';
import { MODEL_TOOLS, runModelTool } from '../models/copilot-models.tools';
import { partForScreen, partScreens } from '../models/part-screens';
import { withConfirmationWrites } from './session-writes.fixture';

/** A fake MESH4 service: every look returns a card, and records what it was asked. */
function fakeModels(over: Record<string, any> = {}) {
  const card = (kind: string, extra: Record<string, any> = {}) => ({
    id: `card-${kind}`,
    kind,
    chatbotId: 'bot',
    messageId: 'm2',
    part: null,
    at: '2026-12-17T00:00:00Z',
    ...extra,
  });
  return {
    enabled: () => true,
    isCreator: jest.fn(async () => true),
    scope: jest.fn(async (_bot: string, asked: unknown) =>
      typeof asked === 'string' && asked.startsWith('safety')
        ? { part: null, refused: 'safety_locked' }
        : { part: null },
    ),
    options: jest.fn(async () =>
      card('options', {
        current: { model: 'openai/gpt-6-luna', source: 'ally' },
        models: [],
        pickReason: 'router_off',
      }),
    ),
    costs: jest.fn(async () =>
      card('costs', { byGroup: [], byPart: null, biggest: null }),
    ),
    preview: jest.fn(async () =>
      card('preview', {
        before: { cost: { perReplyMicros: 3600, basis: { enough: true } } },
        after: { cost: { perReplyMicros: 400, basis: { enough: true } } },
      }),
    ),
    planTest: jest.fn(async (_b: string, _p: unknown, sides: any) =>
      card(sides.kind, {
        a: {},
        b: {},
        test: {
          status: 'needs_confirm',
          reason: null,
          plan: { chats: 3, costMicros: 1_000, gate: 'run' },
        },
      }),
    ),
    start: jest.fn(),
    rollbackValue: jest.fn(async () => ({ parts: {} })),
    previewRecipe: jest.fn(async () => []),
    ...over,
  };
}

const proposeFirst = async (_bot: string, name: string, value: unknown) => {
  const field = configField(name)!;
  throw new ConfirmRequired(
    field,
    null,
    value,
    true,
    field.confirm ? 'confirm' : 'change',
  );
};

function setup(models = fakeModels()) {
  const registry = {
    write: jest.fn(proposeFirst),
    read: jest.fn(),
    snapshot: jest.fn(),
  };
  const service = new AssistantCopilotToolsService(
    registry as never,
    { history: jest.fn(async () => []) } as never,
    {} as never,
    { notes: jest.fn(async () => []), addNote: jest.fn() } as never,
    {
      findOne: jest.fn(async () => ({ metadata: {} })),
      ...withConfirmationWrites(jest.fn(async () => undefined)),
    } as never,
    {} as never,
    {} as never,
    { record: jest.fn() } as never,
    { complete: jest.fn() } as never,
    { getPromptByCode: jest.fn() } as never,
    {} as never, // book
    {} as never, // interview
    {} as never, // upgrades
    undefined, // exact answers
    {
      definitions: () => ACTION_TOOLS.map((name) => ({ name })),
    } as never,
    {} as never, // mistakes
    {} as never, // check
    {} as never, // templates
    undefined, // drafts
    models as never,
  );
  return { service, registry, models };
}

const ctx = () => ({
  chatbotId: 'bot',
  sessionId: 's1',
  userId: 1,
  creatorUserId: 1,
  messageId: 'm2',
  sideCalls: 0,
  screen: 'knowledge',
  afterTurn: [] as Array<() => void>,
});

describe('MESH4: the one tool registry', () => {
  const prev = { ...process.env };
  beforeAll(() => {
    process.env.MESH_RECIPE_ENABLED = 'true';
    process.env.MESH_WALLET_ENABLED = 'true';
  });
  afterAll(() => {
    process.env = prev;
  });

  it('has exactly one entry for every tool the Copilot can be offered, and none left over', () => {
    const { service } = setup();
    const offered = service
      .definitions({ book: true, interview: true })
      .map((d) => d.name);
    // Offered only while sessions are on; registered all the same.
    const all = new Set([
      ...offered,
      ...GROUPED_TOOL_NAMES,
      ...ACTION_TOOLS,
      ...MODEL_TOOLS,
      'check_session',
      'check_upgrade',
    ]);
    const missing = [...all].filter((name) => !TOOL_REGISTRY[name]);
    const extra = Object.keys(TOOL_REGISTRY).filter((name) => !all.has(name));
    expect(missing).toEqual([]);
    expect(extra).toEqual([]);
  });

  it('gives every tool a plain name and a level, and every change a sentence and an undo', () => {
    for (const [name, entry] of Object.entries(TOOL_REGISTRY)) {
      expect(`${name}: ${entry.plain}`).toMatch(/: \S/);
      expect(['look', 'change_draft', 'reaches_money', 'turn']).toContain(
        entry.level,
      );
      if (entry.level === 'change_draft' || entry.level === 'reaches_money') {
        expect(entry.change).toBeTruthy();
        expect(entry.undo).toBeTruthy();
      }
    }
  });

  it('offers the six MESH4 tools only while the switch is on', () => {
    const off = setup(fakeModels({ enabled: () => false }));
    const on = setup();
    const names = (s: AssistantCopilotToolsService) =>
      s.definitions().map((d) => d.name);
    expect(names(off.service)).not.toEqual(
      expect.arrayContaining([...MODEL_TOOLS]),
    );
    expect(names(on.service)).toEqual(expect.arrayContaining([...MODEL_TOOLS]));
  });

  it('a budget or cap reaches money; a model or limit is a draft change', () => {
    expect(levelOf('set_ai_and_costs', { changes: { botMonthlyCap: 5 } })).toBe(
      'reaches_money',
    );
    expect(
      levelOf('set_ai_and_costs', { changes: { conversationCap: 0.5 } }),
    ).toBe('reaches_money');
    expect(levelOf('set_ai_and_costs', { changes: { recipe: {} } })).toBe(
      'change_draft',
    );
    expect(TOOL_REGISTRY.roll_back_ai.level).toBe('change_draft');
  });
});

describe('MESH4: each tool keeps its level', () => {
  const prev = { ...process.env };
  beforeAll(() => {
    process.env.MESH_RECIPE_ENABLED = 'true';
    process.env.MESH_WALLET_ENABLED = 'true';
  });
  afterAll(() => {
    process.env = prev;
  });

  it.each([
    ['see_model_options', {}],
    ['see_costs', {}],
    ['preview_cost', { model: 'openai/gpt-5.4-mini' }],
    ['test_on_past_chats', { steps: 2 }],
    [
      'compare_models',
      { modelA: 'openai/gpt-6-luna', modelB: 'openai/gpt-5.4-mini' },
    ],
  ])(
    '%s is a look: it shows a card and writes nothing',
    async (name, input) => {
      const t = setup();
      const out = await t.service.execute(name, input, ctx() as never);
      expect(TOOL_REGISTRY[name].level).toBe('look');
      expect(t.registry.write).not.toHaveBeenCalled();
      expect(out.events?.[0]?.event).toBe('ai_cost');
    },
  );

  it('roll_back_ai proposes a change card on the recipe and writes nothing itself', async () => {
    const t = setup();
    const out = await t.service.execute('roll_back_ai', {}, ctx() as never);
    expect(t.registry.write).toHaveBeenCalledTimes(1);
    expect(t.registry.write.mock.calls[0][1]).toBe('recipe');
    // Copilot-origin and unconfirmed: the registry turns it into a card.
    // The fake's type names three arguments; the real write takes a fourth, its options.
    const options = (t.registry.write.mock.calls[0] as unknown[])[3] as {
      origin?: string;
      confirmed?: boolean;
    };
    expect(options).toMatchObject({ origin: 'copilot' });
    expect(options.confirmed).toBeFalsy();
    expect(out.events?.some((e) => (e.data as any).field === 'recipe')).toBe(
      true,
    );
  });

  it('a cap on set_ai_and_costs is its own confirm card', async () => {
    const t = setup();
    const out = await t.service.execute(
      'set_ai_and_costs',
      { changes: { botMonthlyCap: 5 } },
      ctx() as never,
    );
    expect((out.events?.[0]?.data as any)?.kind).toBe('confirm');
  });

  it('a cheap test starts only after the turn is saved', async () => {
    const t = setup();
    const c = ctx();
    await t.service.execute('test_on_past_chats', { steps: 2 }, c as never);
    expect(t.models.start).not.toHaveBeenCalled();
    expect(c.afterTurn).toHaveLength(1);
    c.afterTurn[0]();
    expect(t.models.start).toHaveBeenCalledTimes(1);
  });

  it('a test that needs a confirm is not started by the Copilot', async () => {
    const models = fakeModels({
      planTest: jest.fn(async () => ({
        id: 'c',
        kind: 'test',
        test: {
          status: 'needs_confirm',
          reason: null,
          plan: { chats: 10, costMicros: 120_000, gate: 'confirm' },
        },
      })),
    });
    const t = setup(models);
    const c = ctx();
    const out = await t.service.execute(
      'test_on_past_chats',
      { model: 'openai/gpt-5.4-mini' },
      c as never,
    );
    expect(c.afterTurn).toHaveLength(0);
    expect(out.modelResult.status).toBe('needs_confirm');
  });

  it('only the bot’s creator is shown costs or models', async () => {
    const t = setup(fakeModels({ isCreator: jest.fn(async () => false) }));
    for (const name of MODEL_TOOLS) {
      const out = await t.service.execute(
        name,
        { modelA: 'a', modelB: 'b' },
        ctx() as never,
      );
      expect(out.modelResult.error).toBe('only_creator');
      expect(out.events ?? []).toEqual([]);
    }
  });

  it('never offers or tests a safety model: every tool refuses a safety part', async () => {
    const t = setup();
    for (const name of MODEL_TOOLS) {
      const out = await t.service.execute(
        name,
        {
          part: 'safety:crisis',
          model: 'openai/gpt-5.4-mini',
          modelA: 'a',
          modelB: 'b',
        },
        ctx() as never,
      );
      expect(out.modelResult.error).toBe('safety_locked');
      expect(out.events ?? []).toEqual([]);
    }
    expect(t.registry.write).not.toHaveBeenCalled();
  });

  it('gives the model no figures to repeat', async () => {
    const t = setup();
    for (const name of ['see_model_options', 'see_costs', 'preview_cost']) {
      const out = await t.service.execute(
        name,
        { model: 'openai/gpt-5.4-mini' },
        ctx() as never,
      );
      expect(JSON.stringify(out.modelResult)).not.toMatch(/micros|\$\d/i);
    }
  });
});

describe('MESH4: the rules counted in code', () => {
  it('runs under $0.05, asks from $0.05 to $1, refuses above $1; an unpriced test asks', () => {
    expect(testGate(49_999)).toBe('run');
    expect(testGate(50_000)).toBe('confirm');
    expect(testGate(1_000_000)).toBe('confirm');
    expect(testGate(1_000_001)).toBe('refuse');
    expect(testGate(null)).toBe('confirm');
  });

  it('samples 10 chats unless asked, never more than 20', () => {
    expect(sampleSize(undefined)).toBe(10);
    expect(sampleSize(3)).toBe(3);
    expect(sampleSize(50)).toBe(20);
    expect(sampleSize(0)).toBe(10);
  });

  it('counts the plain verdict from the judge’s verdicts', () => {
    expect(countVerdicts(['same', 'same']).verdict).toBe('same');
    expect(countVerdicts(['same', 'better']).verdict).toBe('better');
    expect(countVerdicts(['worse', 'same']).verdict).toBe('worse');
    expect(countVerdicts(['worse', 'better']).verdict).toBe('mixed');
    expect(countVerdicts([null, null]).verdict).toBe('none');
    expect(countVerdicts(['changed_as_asked', null]).counts).toEqual({
      better: 0,
      same: 0,
      worse: 0,
      changed: 1,
      notJudged: 1,
    });
  });

  it('spots a reply that states a figure itself', () => {
    for (const said of [
      'It costs $0.004 a reply',
      '₹2 per chat',
      '40% cheaper',
      '3 dollars',
    ]) {
      expect(statesAFigure(said)).toBe(true);
    }
    for (const said of [
      'It is cheaper; the card shows the figures.',
      'Try 10 past chats',
      'GPT-5.4 mini',
    ]) {
      expect(statesAFigure(said)).toBe(false);
    }
  });
});

describe('MESH4: the one section → part map', () => {
  const parts = partScreens(
    [
      { key: 'donors', name: 'Donors' },
      { key: 'shifts', name: 'Volunteer shifts' },
    ],
    true,
  );

  it('maps today’s sections and PL1’s part ids to parts with a model', () => {
    expect(partForScreen('knowledge', parts)).toBe('knowledge');
    expect(partForScreen('build', parts)).toBe('bot');
    expect(partForScreen('instructions', parts)).toBe('bot');
    expect(partForScreen('lists:shifts', parts)).toBe('tables:shifts');
    expect(partForScreen('languages', parts)).toBe('settings:translation');
    expect(partForScreen('flows', parts)).toBe('procedures:session');
    expect(partForScreen('memory', parts)).toBe('memory');
  });

  it('is the whole bot for anything else, two lists, or the safety part', () => {
    expect(partForScreen('settings', parts)).toBeNull();
    expect(partForScreen('lists', parts)).toBeNull();
    expect(partForScreen('safety', parts)).toBeNull();
    expect(partForScreen(undefined, parts)).toBeNull();
  });

  it('opens a list by its key and carries its name', () => {
    expect(parts.find((p) => p.ref === 'tables:donors')).toMatchObject({
      screen: 'lists:donors',
      label: 'Donors',
      screenPart: 'lists',
    });
    expect(parts.find((p) => p.ref === 'settings:tone')?.hasModel).toBe(false);
  });
});

describe('MESH4: runModelTool off', () => {
  it('refuses while the switch is off', async () => {
    const out = await runModelTool(
      'see_costs',
      {},
      {
        models: fakeModels({ enabled: () => false }) as never,
        chatbotId: 'bot',
        userId: 1,
        messageId: 'm',
        screen: null,
        afterTurn: [],
        proposeRecipe: jest.fn(),
      },
    );
    expect(out.modelResult.error).toBe('unavailable');
  });
});
