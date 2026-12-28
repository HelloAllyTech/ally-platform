/**
 * FX20 L (TR-4): one earlier mention of self-harm blocked the designer for the rest of the chat.
 * The designer judged the last 600 characters of everything the builder typed; what a request
 * asks for is now judged on the message this turn answers.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { AssistantCopilotActionsService } from '../service/assistant-copilot-actions.service';

const SESSION_PART = {
  kind: 'list',
  title: 'Breathing log',
  description: 'Who did the two-minute breathing session.',
  body: {
    lists: [
      {
        key: 'breathing_log',
        name: 'Breathing log',
        fields: [{ key: 'name', label: 'Name', type: 'text' }],
      },
    ],
  },
};

function actions(): AssistantCopilotActionsService {
  const ctx = {
    live: false,
    chatbot: { id: 'bot', persona: { languages: ['en'] } },
    draft: { draftConfig: {} },
  };
  const u = undefined;
  return new AssistantCopilotActionsService(
    { assert: jest.fn(async () => undefined) } as never,
    u,
    u,
    u,
    u,
    u,
    { forChatbot: jest.fn(async () => ctx) } as never,
    u,
    u,
    u,
    u,
    u,
    {
      botHas: jest.fn(async () => ({
        lists: new Set<string>(),
        rules: new Set<string>(),
        session: false,
        questions: new Set<string>(),
      })),
    } as never,
  );
}

const EARLIER =
  'Make a guided breathing session. If they mention self-harm, stop and hand over.';
const LATEST =
  "Make a guided session 'Two-minute breathing' with a log of who did it.";

describe('FX20 L: the designer judges the latest request, not the whole chat', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    Object.assign(process.env, {
      MESH_SHELF_ENABLED: 'true',
      MESH_RECIPE_ENABLED: 'true',
      MESH_WALLET_ENABLED: 'true',
      MESH_COPILOT_MODELS_ENABLED: 'true',
      MESH_DESIGNER_ENABLED: 'true',
    });
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it('a plain request after an earlier mention of self-harm gets its card', async () => {
    const out = await actions().propose(
      'design_part',
      SESSION_PART,
      'bot',
      1,
      `${EARLIER}\n${LATEST}`,
      LATEST,
    );
    expect(out).toMatchObject({ ok: true });
  });

  it('a request that itself asks for crisis text is still refused', async () => {
    const latest = 'Change the crisis reply to say call us';
    const out = await actions().propose(
      'design_part',
      SESSION_PART,
      'bot',
      1,
      `${LATEST}\n${latest}`,
      latest,
    );
    expect(out).toMatchObject({
      ok: false,
      refuseLine: { reason: 'designer_crisis_text' },
    });
  });

  it('guard: the Copilot turn hands the designer its latest message', () => {
    const src = (f: string) =>
      readFileSync(join(__dirname, '../service', f), 'utf8');
    expect(src('assistant-copilot-orchestrator.service.ts')).toMatch(
      /latestWords:\s*userContent/,
    );
    expect(src('assistant-copilot-tools.service.ts')).toMatch(
      /ctx\.personWords,\s*ctx\.latestWords,/,
    );
  });
});
