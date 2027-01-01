// Only the edges are faked: the MCP client (network, Google and GitHub credentials), the model
// and `createAgent`. The middleware is the real one, so this pins what the agent is built with.
const mockListTools = jest.fn();
jest.mock('@langchain/mcp-adapters', () => ({
  MultiServerMCPClient: jest.fn(() => ({ listTools: mockListTools })),
}));
jest.mock('google-auth-library', () => ({ GoogleAuth: jest.fn() }));
jest.mock('@octokit/auth-app', () => ({ createAppAuth: jest.fn() }));
jest.mock('@langchain/openai', () => ({
  ChatOpenAI: jest.fn(() => ({ model: 'gpt-test' })),
}));
jest.mock('../../util/analytics-google-credentials.util', () => ({
  analyticsGoogleAuthOptions: jest.fn(() => ({})),
}));
jest.mock('langchain', () => ({
  ...jest.requireActual('langchain'),
  createAgent: jest.fn(),
}));

import { Logger } from '@nestjs/common';
import { createAgent } from 'langchain';
import { TOTALS_ONLY_ASKING } from '../../util/totals-only-guard.util';
import {
  createDatalyzeSkillMiddleware,
  DATALYZE_SKILL_NAME,
} from '../../util/datalyze-skill.util';
import { invokeAnalyticalAgent } from '../new-analytical-agent.service';

describe('invokeAnalyticalAgent', () => {
  const env = process.env;

  beforeEach(() => {
    process.env = {
      ...env,
      GITHUB_APP_ID: '1',
      GITHUB_APP_PRIVATE_KEY: 'key',
      GITHUB_APP_INSTALLATION_ID: '2',
    };
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(console, 'log').mockImplementation();
    mockListTools.mockResolvedValue([]);
  });

  afterEach(() => {
    process.env = env;
    jest.restoreAllMocks();
  });

  it('runs with the Datalyze skill pinned and the personal-data guard on', async () => {
    const invoke = jest.fn(async ({ messages }: { messages: unknown[] }) => ({
      messages,
      structuredResponse: { response: '113 learners' },
    }));
    (createAgent as jest.Mock).mockReturnValue({ invoke });

    const result = await invokeAnalyticalAgent('How many learners?');

    const { middleware } = (createAgent as jest.Mock).mock.calls[0][0] as {
      middleware: { name: string }[];
    };
    expect(middleware.map((m) => m.name)).toEqual([
      ...createDatalyzeSkillMiddleware().map((m) => m.name),
      'PersonalDataGuard',
    ]);
    expect(invoke).toHaveBeenCalledWith(
      expect.objectContaining({ pinnedSkills: [DATALYZE_SKILL_NAME] }),
      expect.anything(),
    );
    expect(result.response).toEqual({ response: '113 learners' });
  });

  it('checks every query for totals only when another agent asks', async () => {
    const invoke = jest.fn(async ({ messages }: { messages: unknown[] }) => ({
      messages,
      structuredResponse: { response: '113 learners' },
    }));
    (createAgent as jest.Mock).mockClear().mockReturnValue({ invoke });
    await invokeAnalyticalAgent(
      'How many learners?',
      [],
      undefined,
      undefined,
      { totalsOnly: true },
    );
    const given = (createAgent as jest.Mock).mock.calls[0][0] as {
      middleware: { name: string }[];
      systemPrompt: string;
    };
    expect(given.middleware.map((m) => m.name)).toContain('TotalsOnlyGuard');
    expect(given.systemPrompt).toContain(TOTALS_ONLY_ASKING);
  });
});
