import { readFileSync } from 'fs';
import { join } from 'path';
import { StrategyElementStatus } from '../enum/strategy-agent.enum';
import { STRATEGY_DENIED_SOURCES } from '../util/strategy-fence.util';
import { StrategyModelService } from '../service/strategy-model.service';
import { StrategyPassesService } from '../service/strategy-passes.service';

// Element ids are uuids in the database; the model service refuses anything else.
const D1 = 'd1d1d1d1-0000-4000-8000-000000000001';
const H1 = 'a1a1a1a1-0000-4000-8000-000000000002';

/**
 * The non-negotiable rules of docs/strategy-agent/CONTEXT.md that live in services rather than in
 * pure functions: the owner's decisions win (rule 3) and the critic gates every rewrite (rule 10).
 */

function modelWith(
  elements: Array<{ id: string; status: StrategyElementStatus }>,
) {
  const rows = new Map(
    elements.map((e) => [
      e.id,
      {
        ...e,
        sectionKey: 'focus',
        statement: `statement ${e.id}`,
        confidence: '0.6',
        sources: { answerIds: [], editIds: [], evidenceIds: [] },
        retiredAt: null,
      },
    ]),
  );
  const sections = {
    count: jest.fn(async () => 1),
    find: jest.fn(async () => [{ key: 'focus' }]),
  };
  const saved: any[] = [];
  const elementsRepo = {
    findOne: jest.fn(async ({ where }: any) => rows.get(where.id) ?? null),
    count: jest.fn(async () => rows.size),
    create: jest.fn((v: any) => v),
    save: jest.fn(async (v: any) => {
      saved.push({ ...v });
      return { id: v.id ?? 'new-id', ...v };
    }),
  };
  const service = new StrategyModelService(
    sections as any,
    elementsRepo as any,
  );
  return { service, saved };
}

describe('rule 3: the owner decides', () => {
  it("blocks the agent's change to a decided statement and saves nothing", async () => {
    const { service, saved } = modelWith([
      { id: D1, status: StrategyElementStatus.DECIDED },
    ]);
    const result = await service.applyChanges(
      [
        {
          op: 'update',
          elementId: D1,
          sectionKey: 'focus',
          statement: 'something else',
          reason: 'the agent prefers this',
        },
      ],
      'agent',
    );
    expect(result.applied).toHaveLength(0);
    expect(result.blocked).toHaveLength(1);
    expect(saved).toHaveLength(0);
  });

  it('never lets the agent mark a statement decided', async () => {
    const { service, saved } = modelWith([
      { id: H1, status: StrategyElementStatus.HYPOTHESIS },
    ]);
    await service.applyChanges(
      [
        {
          op: 'update',
          elementId: H1,
          sectionKey: 'focus',
          status: StrategyElementStatus.DECIDED,
          reason: 'confident',
        },
      ],
      'agent',
    );
    expect(saved[0].status).toBe(StrategyElementStatus.HYPOTHESIS);
  });

  it('lets the owner change a decided statement', async () => {
    const { service, saved } = modelWith([
      { id: D1, status: StrategyElementStatus.DECIDED },
    ]);
    const result = await service.applyChanges(
      [
        {
          op: 'update',
          elementId: D1,
          sectionKey: 'focus',
          statement: 'the owner changed their mind',
          reason: 'owner answer',
        },
      ],
      'owner',
    );
    expect(result.applied).toHaveLength(1);
    expect(saved[0].statement).toBe('the owner changed their mind');
  });
});

describe('rule 10: no version without the critic', () => {
  function passes(criticResult: any) {
    const documents = {
      publish: jest.fn(async () => undefined),
      latest: jest.fn(),
    };
    const issues = { replaceCriticIssues: jest.fn(async () => undefined) };
    const llm = {
      loadPrompt: jest.fn(async () => 'system'),
      resolveTarget: jest.fn(async () => ({
        provider: 'anthropic',
        model: 'critic-model',
      })),
      structured: jest.fn(async () => criticResult),
    };
    const settings = {
      get: jest.fn(async () => ({ models: {}, ownerUserId: 1 })),
      patchInternal: jest.fn(async () => undefined),
    };
    const model = {
      snapshot: jest.fn(async () => ({
        sections: [
          {
            key: 'focus',
            title: 'Focus',
            purpose: '',
            position: 0,
            elements: [],
          },
        ],
      })),
    };
    const evidence = { recent: jest.fn(async () => []) };
    const service = new StrategyPassesService(
      llm as any,
      {} as any,
      model as any,
      documents as any,
      evidence as any,
      issues as any,
      {} as any,
      {} as any,
      settings as any,
      {} as any,
      {} as any,
    );
    const checkpoints: any[] = [];
    // Resume after research and writing, before the critique; questions already done.
    const ctx = {
      run: {
        id: 'run-1',
        checkpoint: {
          research: true,
          written: true,
          writerProvider: 'openai',
          questions: true,
        },
      },
      ledger: {},
      level: 'normal',
      step: async (_name: string, fn: (log: (x: unknown) => void) => unknown) =>
        fn(() => undefined),
      checkpoint: async (patch: unknown) => {
        checkpoints.push(patch);
      },
    };
    return { service, ctx, documents, issues, llm, checkpoints };
  }

  it('publishes with the score when the critic reviewed it, on another provider', async () => {
    const { service, ctx, documents, llm } = passes({
      status: 'ok',
      value: { score: 72, issues: [] },
      costUsd: 0.1,
      model: 'critic-model',
    });
    await service.deepPass(ctx as any, { discovery: false });
    expect(llm.resolveTarget).toHaveBeenCalledWith(
      expect.objectContaining({ avoidProvider: 'openai' }),
    );
    expect(documents.publish).toHaveBeenCalledWith(
      expect.objectContaining({ score: 72 }),
    );
  });

  it.each([
    { status: 'failed', error: 'provider down', costUsd: 0 },
    { status: 'budget', costUsd: 0 },
  ])('publishes nothing when the critic $status', async (criticResult) => {
    const { service, ctx, documents, issues, checkpoints } =
      passes(criticResult);
    await service.deepPass(ctx as any, { discovery: false });
    expect(documents.publish).not.toHaveBeenCalled();
    expect(issues.replaceCriticIssues).not.toHaveBeenCalled();
    expect(checkpoints).toContainEqual({ published: true });
  });
});

describe('rule 1: the data fence', () => {
  it('no research tool names a denied table or column', () => {
    // Code only: comments may say what the tools never read.
    const source = readFileSync(
      join(__dirname, '..', 'tools', 'strategy-tools.service.ts'),
      'utf8',
    )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    for (const denied of STRATEGY_DENIED_SOURCES) {
      // A column entry ("table.column") is checked by its column, a table by its name.
      const name = denied.includes('.') ? denied.split('.')[1] : denied;
      expect({
        denied,
        found: new RegExp(`\\b${name}\\b`).test(source),
      }).toEqual({
        denied,
        found: false,
      });
    }
  });
});
