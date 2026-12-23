import { BUILDER_MODEL_ALLOWLIST } from 'src/llm/router/openrouter-model';
import type { AgentToolDefinition } from 'src/llm-agent/type/agent-llm.type';
import type { AgentToolOutcome } from 'src/llm-agent/runtime/agent-turn.types';
import { TEST_SAMPLE } from './copilot-models';
import type { PartChange } from './copilot-models';
import type {
  AiCard,
  AiCardOf,
  CopilotModelsService,
} from './copilot-models.service';
import type { PartScreen } from './part-screens';

/**
 * MESH4: the Copilot's six model and cost tools. Their levels, change sentences and undo are in
 * `config/tool-registry.ts` with every other tool. "Change a model or limit" and "Set a budget or
 * cap" are the existing `set_ai_and_costs` fields (`recipe`, `botMonthlyCap`, `conversationCap`);
 * roll back proposes on that same `recipe` card. Nothing here writes a setting.
 */
export const MODEL_TOOLS = [
  'see_model_options',
  'see_costs',
  'preview_cost',
  'test_on_past_chats',
  'compare_models',
  'roll_back_ai',
] as const;
export type ModelTool = (typeof MODEL_TOOLS)[number];

export const isModelTool = (name: string): name is ModelTool =>
  (MODEL_TOOLS as readonly string[]).includes(name);

const partProperty = (parts?: readonly string[]) => ({
  type: 'string',
  description:
    'The part it is about. Leave out for the open part: <where part="…"> names it, and "this" ' +
    'means it. Another part only when they name it; "bot_wide" only when they ask about the ' +
    'whole bot. Never a safety part.',
  ...(parts?.length ? { enum: [...parts, 'bot_wide'] } : {}),
});

const MODEL = {
  type: 'string',
  enum: [...BUILDER_MODEL_ALLOWLIST],
};

const CHANGE = {
  model: { ...MODEL, description: 'The model to try for the part.' },
  steps: { type: 'integer', minimum: 1, maximum: 6 },
  when: { type: 'string', enum: ['always', 'hard', 'asked'] },
};

const CHATS = {
  type: 'integer',
  minimum: 1,
  maximum: TEST_SAMPLE.max,
  description: `How many past chats (default ${TEST_SAMPLE.default}, at most ${TEST_SAMPLE.max}).`,
};

/** Shared by every MESH4 tool: the card carries the figures. */
const NO_FIGURES =
  'The card shows every price, cost and score with its date; never state a number yourself. ' +
  'A question about this bot’s cost, spend, price or models is answered with one of these ' +
  'cards, never from memory and never with "I can’t see that": call the tool.';

// COPY: TEXTS-MESH4 (tool descriptions are for the model, not the builder)
export const modelToolDefinitions = (
  parts?: readonly string[],
): AgentToolDefinition[] => [
  {
    name: 'see_model_options',
    description:
      'Show the models this part may use, each with its cost per reply and per month and its ' +
      'test-bench score, and why one can’t be chosen now. Use it for "can it be cheaper?" or ' +
      '"which model is best?". Never suggests a safety model. ' +
      NO_FIGURES,
    input_schema: {
      type: 'object',
      properties: { part: partProperty(parts) },
    },
  },
  {
    name: 'see_costs',
    description:
      'Show what this good bot has cost this month, by part where the call log has it and by ' +
      'job, and the biggest cost. Use it whenever they ask what it costs, cost or spent ("what ' +
      'did it cost this month?", "how much so far?", "what costs the most?", "cost by part"), ' +
      'not for "what will it cost a month?": see_model_options shows each model’s cost a ' +
      'month, the one it uses now included. ' +
      NO_FIGURES,
    input_schema: {
      type: 'object',
      properties: { part: partProperty(parts) },
    },
  },
  {
    name: 'preview_cost',
    description:
      'Show the cost per reply and per month before and after a change to a part’s model or ' +
      'limits, without changing anything. ' +
      NO_FIGURES,
    input_schema: {
      type: 'object',
      properties: { part: partProperty(parts), ...CHANGE },
    },
  },
  {
    name: 'test_on_past_chats',
    description:
      'Try a change to a part’s model or limits on past chats from the last 30 days (personal ' +
      'details masked), next to how it answers now. Nothing is sent and nothing is saved. The ' +
      'card shows what the test costs first and asks before a larger one; the side-by-side and ' +
      'a verdict counted from the results follow on the card. If they said "last week", say it ' +
      'uses the last 30 days. The result comes later, on the card: in this turn never propose ' +
      'or apply the change and never say how it went; end the turn and let them read the ' +
      'verdict first. ' +
      NO_FIGURES,
    input_schema: {
      type: 'object',
      properties: { part: partProperty(parts), ...CHANGE, chats: CHATS },
    },
  },
  {
    name: 'compare_models',
    description:
      'Put two models head to head for a part on the same past chats (last 30 days, masked). ' +
      'Same cost rule, card and waiting for the result as test_on_past_chats. ' +
      NO_FIGURES,
    input_schema: {
      type: 'object',
      properties: {
        part: partProperty(parts),
        modelA: MODEL,
        modelB: MODEL,
        chats: CHATS,
      },
      required: ['modelA', 'modelB'],
    },
  },
  {
    name: 'roll_back_ai',
    description:
      'Put back the published AI and cost settings (models and limits) for a part, or the whole ' +
      'bot, on one change card. Only what waits for Publish is undone.',
    input_schema: {
      type: 'object',
      properties: { part: partProperty(parts) },
    },
  },
];

/** What the modelResult may say: facts to act on, no figures (the card has them). */
const optionFacts = (card: AiCardOf<'options'>) => ({
  current: card.current.model,
  models: card.models.map((m) => ({
    model: m.model,
    current: m.current,
    available: m.available,
    reason: m.reason,
    cheaperThanCurrent:
      m.cost.perReplyMicros !== null &&
      card.models.find((x) => x.current)?.cost.perReplyMicros != null
        ? m.cost.perReplyMicros <
          card.models.find((x) => x.current)!.cost.perReplyMicros!
        : null,
    benchScored: m.bench !== null,
  })),
});

export interface ModelToolDeps {
  models: CopilotModelsService;
  chatbotId: string;
  userId: number;
  messageId: string;
  screen: string | null;
  afterTurn: Array<() => void>;
  /** Proposes a `recipe` value on the existing set_ai_and_costs card. */
  proposeRecipe: (value: unknown, reason?: string) => Promise<AgentToolOutcome>;
}

const frame = (card: AiCard) => ({ event: 'ai_cost', data: card as never });

const refused = (error: string, message: string): AgentToolOutcome => ({
  modelResult: { ok: false, error, message },
  summary: `Not done: ${error}`,
});

/** One MESH4 tool call. */
export async function runModelTool(
  name: ModelTool,
  input: Record<string, any>,
  deps: ModelToolDeps,
): Promise<AgentToolOutcome> {
  const { models, chatbotId, messageId } = deps;
  if (!models.enabled()) {
    return refused('unavailable', 'Model and cost tools are not switched on.');
  }
  // MESH2 and Stop 1: a bot's AI and costs are its creator's.
  if (!(await models.isCreator(chatbotId, deps.userId))) {
    return {
      modelResult: {
        ok: false,
        error: 'only_creator',
        message:
          'Only the person who created this good bot sees and changes its AI and costs. Say so ' +
          'in one line.',
      },
      summary: 'Not shown: only the creator',
    };
  }
  const scoped = await models.scope(chatbotId, input.part, deps.screen);
  if (scoped.refused === 'safety_locked') {
    return refused(
      'safety_locked',
      'Safety models are set by Ally and never changed to save money. If asked, explain the ' +
        'guarded path: Ally staff change one only after a warning, a typed confirmation and the ' +
        'crisis suite in every language. Never suggest a cheaper safety model.',
    );
  }
  if (scoped.refused === 'no_part') {
    return refused(
      'no_part',
      'That is not one of this good bot’s parts with a model.',
    );
  }
  const part: PartScreen | null = scoped.part;
  const change: PartChange = {
    ...(input.model !== undefined ? { model: input.model } : {}),
    ...(input.steps !== undefined ? { steps: Number(input.steps) } : {}),
    ...(input.when !== undefined ? { when: input.when } : {}),
  };

  switch (name) {
    case 'see_model_options': {
      const card = await models.options(chatbotId, part, messageId);
      return {
        modelResult: { ok: true, shown: 'options card', ...optionFacts(card) },
        summary: 'Showed the model options',
        events: [frame(card)],
      };
    }
    case 'see_costs': {
      const card = await models.costs(chatbotId, part, messageId);
      return {
        modelResult: {
          ok: true,
          shown: 'costs card',
          biggest: card.byPart?.[0]?.ref ?? card.biggest?.group ?? null,
          splitByPart: card.byPart !== null,
        },
        summary: 'Showed the costs',
        events: [frame(card)],
      };
    }
    case 'preview_cost': {
      if (!Object.keys(change).length) {
        return refused('nothing_to_change', 'Give a model, steps or when.');
      }
      const card = await models.preview(chatbotId, part, change, messageId);
      const before = card.before.cost.perReplyMicros;
      const after = card.after.cost.perReplyMicros;
      return {
        modelResult: {
          ok: true,
          shown: 'cost preview card',
          cheaper: before !== null && after !== null ? after < before : null,
          monthly: card.after.cost.basis.enough,
        },
        summary: 'Showed the cost before and after',
        events: [frame(card)],
      };
    }
    case 'test_on_past_chats':
    case 'compare_models': {
      const sides =
        name === 'compare_models'
          ? {
              kind: 'compare' as const,
              a: { model: input.modelA },
              b: { model: input.modelB },
            }
          : { kind: 'test' as const, a: {}, b: change };
      if (name === 'test_on_past_chats' && !Object.keys(change).length) {
        return refused(
          'nothing_to_change',
          'Give a model, steps or when to try.',
        );
      }
      const card = await models.planTest(
        chatbotId,
        part,
        sides,
        input.chats,
        messageId,
      );
      if (
        card.test.status === 'needs_confirm' &&
        card.test.plan.gate === 'run'
      ) {
        card.test = { ...card.test, status: 'running' };
        deps.afterTurn.push(() => models.start(card, card.test.plan.chats));
      }
      return {
        modelResult: {
          ok: !['refused', 'no_chats'].includes(card.test.status),
          shown: `${card.kind} card`,
          status: card.test.status,
          reason: card.test.reason,
          note:
            card.test.status === 'needs_confirm'
              ? 'The card shows the cost and a button to run it; wait for the builder.'
              : card.test.status === 'running'
                ? 'It runs now; the results appear on the card.'
                : card.test.status === 'no_chats'
                  ? 'No past chats from the last 30 days to test on. Offer the bench sets instead.'
                  : 'Refused before it ran; the card says why.',
        },
        summary:
          card.test.status === 'refused'
            ? `Not run: ${card.test.reason}`
            : card.test.status === 'no_chats'
              ? 'No past chats to test on'
              : `Planned a ${card.kind} on ${card.test.plan.chats} past chat(s)`,
        events: [frame(card)],
      };
    }
    case 'roll_back_ai': {
      const value = await models.rollbackValue(chatbotId, part);
      if (!value) {
        return {
          modelResult: {
            ok: true,
            nothing: true,
            message:
              'Nothing waits for Publish there: it already matches what people get.',
          },
          summary: 'Nothing to roll back',
        };
      }
      // Stop 1: the approved change sentence, on the card and in History.
      return deps.proposeRecipe(
        value,
        'Put back the published AI and cost settings.',
      );
    }
  }
}
