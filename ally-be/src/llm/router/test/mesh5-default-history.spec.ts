import { ModelRouterConfigService } from '../model-router-config.service';
import {
  BUILDER_MODEL_ALLOWLIST,
  toOpenRouterModel,
} from '../openrouter-model';

/** MESH5 §2e: every change of Ally's default model for a job leaves a history row. */

const build = (failHistory = false) => {
  const rows = new Map<string, any>();
  const history: any[][] = [];
  const repo = {
    find: jest.fn(async ({ where }: any) =>
      where.map((w: any) => rows.get(w.name)).filter(Boolean),
    ),
    findOne: jest.fn(async ({ where }: any) => rows.get(where.name) ?? null),
    update: jest.fn(async ({ id }: any, patch: any) => {
      for (const row of rows.values())
        if (row.id === id) row.value = patch.value;
    }),
    create: jest.fn((row: any) => row),
    save: jest.fn(async (row: any) => {
      rows.set(row.name, { id: row.name, ...row });
    }),
    manager: {
      query: jest.fn(async (_sql: string, params: any[]) => {
        if (failHistory) throw new Error('no table');
        history.push(params);
      }),
    },
  };
  const service = new ModelRouterConfigService(
    { get: () => undefined } as any,
    repo as any,
  );
  return { service, history };
};

const JOB = 'whatsapp-agent-step';
const [A, B] = BUILDER_MODEL_ALLOWLIST.map(toOpenRouterModel);

describe('MESH5 default model history', () => {
  it('records a change by hand, then a proposal, then a roll back, then a reset', async () => {
    const { service, history } = build();
    await service.setJobModels(JOB, { model: A }, 3);
    await service.setJobModels(JOB, { model: B }, 4, {
      why: 'proposal',
      proposalId: 'p-1',
    });
    await service.setJobModels(JOB, { model: A }, 4, {
      why: 'rollback',
      proposalId: 'p-1',
    });
    await service.resetJob(JOB, 5);
    expect(history).toEqual([
      [JOB, null, A, 'manual', null, 3],
      [JOB, A, B, 'proposal', 'p-1', 4],
      [JOB, B, A, 'rollback', 'p-1', 4],
      [JOB, A, null, 'manual', null, 5],
    ]);
  });

  it('a fallback-only change or no change is not a default change', async () => {
    const { service, history } = build();
    await service.setJobModels(JOB, { fallbackModel: A }, 3);
    await service.setJobModels(JOB, { model: A }, 3);
    await service.setJobModels(JOB, { model: A }, 3);
    expect(history).toHaveLength(1);
  });

  it('a history write that fails never undoes the change', async () => {
    const { service } = build(true);
    const job = await service.setJobModels(JOB, { model: A }, 3);
    expect(job.model).toBe(A);
  });
});
