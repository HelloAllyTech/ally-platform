import { AgentGatewayRefusal } from '../agent-gateway.types';
import {
  AgentCodeQuestionService,
  CODE_QUESTION_RESERVE_USD,
  cleanCodeAnswer,
} from '../code-questions/agent-code-question.service';

describe('cleanCodeAnswer', () => {
  it('keeps path:line citations inside service folders only', () => {
    const out = cleanCodeAnswer({
      answer: ' It ranks drafts. ',
      citations: [
        'ally-be/src/strategy-agent/engine/strategy-ranker.ts:12',
        { file: 'ally-ai/app/main.py', line: 3 },
        '../etc/passwd:1',
        'infra/secret.yml:4',
        'no line',
      ],
      confidence: 3,
    });
    expect(out).toEqual({
      answer: 'It ranks drafts.',
      citations: [
        {
          file: 'ally-be/src/strategy-agent/engine/strategy-ranker.ts',
          line: 12,
        },
        { file: 'ally-ai/app/main.py', line: 3 },
      ],
      confidence: 1,
    });
    expect(cleanCodeAnswer({ answer: '  ' })).toBeNull();
  });
});

describe('AgentCodeQuestionService', () => {
  function build(existing = 0) {
    const queries: Array<[string, unknown[]]> = [];
    const dataSource = {
      query: jest.fn(async (sql: string, params: unknown[]) => {
        queries.push([sql, params]);
        if (sql.includes('count(*)')) return [{ count: existing }];
        if (sql.startsWith('INSERT')) return [{ id: 'q-1' }];
        if (sql.includes('SELECT id, agent')) {
          return [
            {
              id: 'q-1',
              agent: 'a',
              runId: 'r',
              question: 'Q?',
              repos: [],
              status: 'running',
            },
          ];
        }
        return [];
      }),
    };
    const github = { dispatchWorkflow: jest.fn(async () => new Date()) };
    const llmUsage = { record: jest.fn(async () => undefined) };
    const service = new AgentCodeQuestionService(
      dataSource as any,
      github as any,
      { githubMonorepo: 'ally-platform' } as any,
      llmUsage as any,
    );
    return { service, queries, github, llmUsage };
  }

  it('reserves, records and dispatches, keeping only known services', async () => {
    const t = build();
    const reserve = jest.fn(async () => true);
    const out = await t.service.ask({
      agent: 'a',
      runId: 'r',
      question: 'How are drafts ranked?',
      repos: ['ally-be', 'evil'],
      reserve,
    });
    expect(out).toMatchObject({ ok: true, questionId: 'q-1' });
    expect(reserve).toHaveBeenCalledWith(CODE_QUESTION_RESERVE_USD);
    const insert = t.queries.find(([sql]) => sql.startsWith('INSERT'))!;
    expect(insert[1][3]).toBe(JSON.stringify(['ally-be']));
    expect(t.github.dispatchWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({
        workflow: 'agent-code-question.yml',
        inputs: { question_id: 'q-1' },
      }),
    );
  });

  it('refuses past the per-run limit or with no budget', async () => {
    await expect(
      build(2).service.ask({
        agent: 'a',
        runId: 'r',
        question: 'Q?',
        repos: [],
        reserve: async () => true,
      }),
    ).rejects.toBeInstanceOf(AgentGatewayRefusal);
    await expect(
      build().service.ask({
        agent: 'a',
        runId: 'r',
        question: 'Q?',
        repos: [],
        reserve: async () => false,
      }),
    ).rejects.toBeInstanceOf(AgentGatewayRefusal);
  });

  it('stores an answer and hands it to the asking agent', async () => {
    const t = build();
    const handler = jest.fn(async () => undefined);
    t.service.onAnswer('a', handler);
    const out = await t.service.answer('q-1', {
      answer: 'Yes',
      citations: ['ally-be/x.ts:1'],
    });
    expect(out).toEqual({ ok: true });
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'q-1', runId: 'r' }),
      expect.objectContaining({ answer: 'Yes' }),
    );
  });
});
