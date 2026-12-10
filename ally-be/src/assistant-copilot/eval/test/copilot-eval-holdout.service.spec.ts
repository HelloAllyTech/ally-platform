import { DEV_CASES } from '../cases';
import { CopilotEvalHoldoutService } from '../service/copilot-eval-holdout.service';

/** The holdout's store: what it refuses, what it keeps, and that it never hands a case back. */
function setup(active: any[] = []) {
  const saved: any[] = [];
  const repo = {
    find: jest.fn(async () => active),
    count: jest.fn(async () => active.length),
    update: jest.fn(async () => ({ affected: active.length })),
    save: jest.fn(async (rows: any[]) => {
      saved.push(...rows);
      return rows;
    }),
    create: jest.fn((row: any) => row),
  };
  const dataSource = {
    getRepository: () => repo,
    transaction: async (work: any) => work({ getRepository: () => repo }),
  };
  return {
    service: new CopilotEvalHoldoutService(dataSource as never),
    repo,
    saved,
  };
}

const heldCase = (id: string) => ({
  ...JSON.parse(JSON.stringify(DEV_CASES[0])),
  id,
  split: 'dev',
});

describe('CopilotEvalHoldoutService', () => {
  it('refuses a load whole, with each bad case’s id and problems', async () => {
    const t = setup();
    const bad = { ...heldCase('held-bad'), messages: [] };
    const taken = heldCase(DEV_CASES[1].id);
    const error = await t.service
      .replace([heldCase('held-ok'), bad, taken], 9)
      .catch((e) => e);
    expect(error.getResponse()).toMatchObject({
      errorCode: 'invalid_holdout',
      details: {
        problems: [
          {
            index: 1,
            id: 'held-bad',
            problems: [expect.stringMatching(/messages/)],
          },
          {
            index: 2,
            id: DEV_CASES[1].id,
            problems: [expect.stringMatching(/dev case/)],
          },
        ],
      },
    });
    expect(t.repo.save).not.toHaveBeenCalled();
  });

  it('archives the holdout before and keeps the new one as holdout cases, answering with counts only', async () => {
    const t = setup([]);
    const result = await t.service.replace(
      [heldCase('held-1'), heldCase('held-2')],
      9,
    );
    expect(t.repo.update).toHaveBeenCalled();
    expect(t.saved.map((row) => [row.caseId, row.payload.split])).toEqual([
      ['held-1', 'holdout'],
      ['held-2', 'holdout'],
    ]);
    expect(t.saved.every((row) => row.loadedBy === 9)).toBe(true);
    expect(JSON.stringify(result)).not.toContain(DEV_CASES[0].messages[0]);
  });

  it('serves loaded cases only as holdout, and reports none as "no holdout"', async () => {
    const empty = setup([]);
    await expect(empty.service.cases()).resolves.toEqual([]);
    await expect(empty.service.status()).resolves.toMatchObject({
      cases: 0,
      loadedAt: null,
    });
    const row = {
      caseId: 'held-1',
      payload: { ...heldCase('held-1'), split: 'dev' },
      loadedBy: 9,
      archivedAt: null,
      createdAt: new Date(),
    };
    const loaded = setup([row]);
    const [c] = await loaded.service.cases();
    expect(c).toMatchObject({ id: 'held-1', split: 'holdout' });
    await expect(loaded.service.status()).resolves.toMatchObject({
      cases: 1,
      loadedBy: 9,
      byKind: { [row.payload.kind]: 1 },
    });
  });
});
