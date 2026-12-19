import { BadRequestException } from '@nestjs/common';
import {
  IMPACT_MIN_RUNS,
  RoleplayLabBriefingService,
  lessonImpact,
} from '../service/roleplay-lab-briefing.service';

const runs = (n: number, refs: string[], passed: number, total = 10) =>
  Array.from({ length: n }, () => ({ lessonRefs: refs, passed, total }));

describe('lessonImpact', () => {
  it('says too few until both sides have enough scored builds', () => {
    const rows = [
      ...runs(IMPACT_MIN_RUNS - 1, ['ING-005-L1'], 9),
      ...runs(8, [], 5),
    ];
    const [row] = lessonImpact(rows);
    expect(row.verdict).toBe('too_few');
    expect(row.delta).toBeNull();
  });

  it('calls a lesson that lifts the pass rate helpful', () => {
    const rows = [...runs(6, ['ING-005-L1'], 9), ...runs(6, ['ING-009-L2'], 5)];
    const byRef = Object.fromEntries(lessonImpact(rows).map((r) => [r.ref, r]));
    expect(byRef['ING-005-L1'].verdict).toBe('helps');
    expect(byRef['ING-009-L2'].verdict).toBe('hurts');
  });

  it('calls a small gap no difference and ignores unscored briefings', () => {
    const rows = [
      ...runs(6, ['ING-005-L1'], 8),
      ...runs(6, [], 8),
      { lessonRefs: ['ING-005-L1'], passed: 0, total: 0 },
    ];
    const [row] = lessonImpact(rows);
    expect(row.with).toBe(6);
    expect(row.verdict).toBe('no_difference');
  });
});

describe('RoleplayLabBriefingService', () => {
  const build = (found: unknown[], impactRows: unknown[] = []) => {
    const saved: any[] = [];
    const repo: any = {
      create: (x: unknown) => x,
      save: jest.fn(async (x: any) => {
        saved.push(x);
        return { ...x, id: 'u1' };
      }),
      findOneOrFail: jest.fn(async () => ({ id: 'u1', number: 7 })),
      findOne: jest.fn(),
      createQueryBuilder: () => ({
        where: () => ({
          orderBy: () => ({
            limit: () => ({ getMany: async () => impactRows }),
          }),
        }),
      }),
    };
    const ledger: any = { find: jest.fn(async () => ({ entries: found })) };
    const failures: any = { summary: jest.fn(async () => ({ kinds: [] })) };
    return {
      svc: new RoleplayLabBriefingService(repo, ledger, failures),
      repo,
      saved,
    };
  };

  it('logs the pack and leaves out lessons measured to hurt', async () => {
    const impactRows = [
      ...runs(6, ['ING-009-L2'], 4),
      ...runs(6, ['ING-005-L1'], 9),
    ].map((r) => ({
      lessonRefs: r.lessonRefs,
      passed: r.passed,
      total: r.total,
    }));
    const { svc, saved } = build(
      [{ ref: 'ING-009-L2' }, { ref: 'ING-005-L1' }],
      impactRows,
    );
    const pack = await svc.assemble(
      { roleplay: 'LAB-002' },
      { userId: 1, keyId: 'k' },
    );
    expect(pack.briefing).toBe('BRF-7');
    expect(pack.lessons.map((l: any) => l.ref)).toEqual(['ING-005-L1']);
    expect(saved[0].lessonRefs).toEqual(['ING-005-L1']);
  });

  it('refuses a malformed outcome', async () => {
    const { svc } = build([]);
    await expect(
      svc.recordOutcome({ briefing: 'BRF-1', passed: 5, total: 3 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      svc.recordOutcome({ briefing: 'x', passed: 1, total: 3 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
