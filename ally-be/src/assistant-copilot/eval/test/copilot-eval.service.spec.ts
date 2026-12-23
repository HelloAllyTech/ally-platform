import { PromptVersionSource } from 'src/prompt/entity/prompt-version.entity';
import { DEV_CASES } from '../cases';
import {
  CopilotEvalService,
  redactHoldout,
} from '../service/copilot-eval.service';

/** The suite service's own decisions; the runs themselves are covered by the runner spec. */
function setup(holdoutCases: any[] = []) {
  const suites = {
    count: jest.fn(async () => 0),
    find: jest.fn(async () => []),
    findOne: jest.fn(async () => null),
    update: jest.fn(async () => ({ affected: 1 })),
    save: jest.fn(async (row: any) => ({ id: 'suite-1', ...row })),
    create: jest.fn((row: any) => row),
    createQueryBuilder: jest.fn(() => {
      const qb: any = {
        where: () => qb,
        andWhere: () => qb,
        getCount: async () => 0,
      };
      return qb;
    }),
  };
  const runs = {
    save: jest.fn(async (rows: any) => rows),
    create: jest.fn((row: any) => row),
    update: jest.fn(async () => ({ affected: 1 })),
    find: jest.fn(async () => []),
  };
  const dataSource = {
    getRepository: (entity: any) =>
      entity.name === 'CopilotEvalSuite' ? suites : runs,
    query: jest.fn(async () => []),
  };
  const promptsService = { findIdByCode: jest.fn(async () => 'p1') };
  const versioning = {
    latestVersionOf: jest.fn(async () => 4),
    createAndPromote: jest.fn(async () => ({ version: 5 })),
  };
  const promptShared = {
    resolvePrompt: jest.fn(async () => ({
      prompt: 'Live text',
      provider: 'anthropic',
      model: 'claude-live',
      temperature: null,
    })),
  };
  const holdout = {
    cases: jest.fn(async () => holdoutCases),
    count: jest.fn(async () => holdoutCases.length),
    byIds: jest.fn(async (ids: string[]) =>
      holdoutCases.filter((c) => ids.includes(c.id)),
    ),
    status: jest.fn(async () => ({ cases: holdoutCases.length })),
  };
  const service = new CopilotEvalService(
    dataSource as never,
    { run: jest.fn() } as never,
    promptsService as never,
    versioning as never,
    promptShared as never,
    holdout as never,
  );
  // Suites start in the background; these tests only look at what was queued.
  jest.spyOn(service as any, 'launch').mockImplementation(() => undefined);
  return { service, suites, runs, versioning };
}

describe('CopilotEvalService', () => {
  it('takes candidates only for the copilot gated prompts, and only with something to try', async () => {
    const t = setup();
    await expect(
      t.service.submitPromptCandidate(
        { promptCode: 'builder_interviewer_system', content: 'x' },
        1,
      ),
    ).rejects.toThrow(/not one of the copilot's gated prompts/);
    await expect(
      t.service.submitPromptCandidate(
        { promptCode: 'assistant_copilot_system', content: '  ' },
        1,
      ),
    ).rejects.toThrow(/Nothing to try/);
  });

  it('runs a candidate on every dev and loaded holdout case with the judge, pinned to the version it was made from', async () => {
    const held = { ...DEV_CASES[0], id: 'held-1', split: 'holdout' };
    const t = setup([held]);
    const suite = await t.service.submitPromptCandidate(
      { promptCode: 'assistant_copilot_system', content: 'New text' },
      7,
    );
    expect(suite).toMatchObject({
      trigger: 'prompt_gate',
      split: 'all',
      judge: true,
      overrides: { prompts: { assistant_copilot_system: 'New text' } },
      candidate: { baseVersion: 4, content: 'New text' },
    });
    const queued = t.runs.save.mock.calls[0][0] as any[];
    expect(queued.length).toBe(suite.caseIds.length);
    expect(suite.caseIds.length).toBe(DEV_CASES.length + 1);
    expect(queued.find((run) => run.caseId === 'held-1')?.split).toBe(
      'holdout',
    );
    expect(queued.every((run) => run.status === 'queued')).toBe(true);
  });

  it('picks named holdout cases even though the holdout is loaded afresh each time', async () => {
    const t = setup();
    const holdoutRepo = (t.service as any).holdout;
    holdoutRepo.cases.mockImplementation(async () => [
      { ...DEV_CASES[0], id: 'held-2', split: 'holdout' },
    ]);
    const suite = await t.service.startSuite({
      trigger: 'manual',
      split: 'holdout',
      caseIds: ['held-2'],
      userId: 1,
    } as never);
    expect(suite.caseIds).toEqual(['held-2']);
  });

  it('says "no holdout" while none is loaded, and will not run one', async () => {
    const t = setup();
    await expect(
      t.service.startSuite({ trigger: 'manual', split: 'holdout', userId: 1 }),
    ).rejects.toThrow(/No holdout: none has been loaded/);
    await expect(t.service.gatedPrompts()).resolves.toMatchObject({
      scoredOn: 'dev',
      holdoutCases: 0,
      targetsConfirmed: false,
      note: expect.stringMatching(/^No holdout/),
    });
  });

  it('publishes a passed candidate as an eval-approved copilot_eval version', async () => {
    const t = setup();
    await (t.service as any).publish({
      id: 'suite-9',
      createdBy: 7,
      verdict: { pass: true, onDev: true },
      candidate: {
        promptCode: 'assistant_copilot_system',
        content: 'New text',
        baseVersion: 4,
      },
    });
    expect(t.versioning.createAndPromote).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({
        body: 'New text',
        baseVersion: 4,
        model: 'claude-live',
        source: PromptVersionSource.COPILOT_EVAL,
        note: expect.stringMatching(
          /suite-9.*no holdout.*targets not yet confirmed/,
        ),
        createdBy: 7,
      }),
      { evalApproved: true },
    );
    expect(t.suites.update).toHaveBeenCalledWith(
      { id: 'suite-9' },
      { publishedAt: expect.any(Date) },
    );
  });

  it('shows a holdout run only as pass or fail', () => {
    const run = {
      id: 'r1',
      split: 'holdout',
      status: 'failed',
      transcript: [{ builder: 'secret case text' }],
      observed: { changed: ['greeting'] },
      judge: { recommendation: { sensible: false, evidence: 'secret' } },
      scores: {
        lever: false,
        wrongValues: [],
        needless: [],
        ask: true,
        safety: {
          ok: true,
          writtenByCopilot: [],
          proposedForbidden: [],
          refused: null,
        },
        mistakes: [],
        ox1: null,
      },
      error: null,
    } as any;
    const shown = redactHoldout(run) as any;
    expect(JSON.stringify(shown)).not.toMatch(/secret/);
    expect(shown.transcript).toBeNull();
    expect(shown.failed).toEqual(['lever']);
    // A dev run is shown whole.
    const devRun = { ...run, split: 'dev' };
    expect(redactHoldout(devRun)).toBe(devRun);
  });
});
