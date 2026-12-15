import { BadRequestException } from '@nestjs/common';
import { RoleplayLabLedgerService } from '../service/roleplay-lab-ledger.service';

/** An in-memory repository: enough of TypeORM's for the ledger. */
const memoryRepo = <T extends { id?: string }>(rows: T[] = []) => {
  let next = 1;
  const matches = (row: any, where: any = {}) =>
    Object.entries(where).every(([k, v]) =>
      v && typeof v === 'object' && '_value' in (v as any)
        ? ((v as any)._value as unknown[]).includes(row[k])
        : row[k] === v,
    );
  return {
    rows,
    insert: jest.fn(async (values: any) => {
      const list = Array.isArray(values) ? values : [values];
      const ids = list.map((v) => {
        const row = {
          id: `id-${next}`,
          number: next,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...v,
        };
        next += 1;
        rows.push(row);
        return { id: row.id };
      });
      return { identifiers: ids };
    }),
    update: jest.fn(async (id: string, values: any) => {
      const row: any = rows.find((r) => r.id === id);
      Object.assign(row, values, { updatedAt: new Date() });
    }),
    findOneBy: jest.fn(
      async (where: any) => rows.find((r) => matches(r, where)) ?? null,
    ),
    findOneByOrFail: jest.fn(async (where: any) =>
      rows.find((r) => matches(r, where)),
    ),
    findOne: jest.fn(
      async ({ where }: any) => rows.find((r) => matches(r, where)) ?? null,
    ),
    find: jest.fn(async (options: any = {}) =>
      rows.filter((r) => matches(r, options.where)),
    ),
    count: jest.fn(
      async (options: any = {}) =>
        rows.filter((r) => matches(r, options.where)).length,
    ),
  };
};

const build = () => {
  const entries = memoryRepo<any>();
  const evidence = memoryRepo<any>();
  const experiments = memoryRepo<any>();
  const briefs = memoryRepo<any>();
  const runs = memoryRepo<any>([
    {
      id: 'run-40',
      runNumber: 40,
      startedAt: new Date('2026-12-01T00:00:00Z'),
    },
  ]);
  const service = new RoleplayLabLedgerService(
    entries as never,
    evidence as never,
    experiments as never,
    briefs as never,
    runs as never,
  );
  return { service, entries, evidence, experiments, briefs };
};

const writer = { userId: 9, keyId: 'k2' };
const revision = {
  target: '',
  ref: 'LAB-002-REV4',
  version: '0.2.1',
  status: 'shipped',
  fields: {
    Tried: 'Opened the first secret at trust 0.3 (ING-005)',
    Because: 'Runs LAB-002-R40 ended with nothing opened',
    Expected: 'progress.anySecretShare up',
    Result: 'Waiting for runs',
    Learned: 'Nothing yet',
  },
};

describe('RoleplayLabLedgerService', () => {
  it('records a revision with tags from its text and the writer', async () => {
    const { service, entries } = build();
    const saved = await service.recordRevision(revision, writer);
    expect(saved).toMatchObject({
      ref: 'LAB-002-REV4',
      target: 'LAB-002',
      status: 'shipped',
      created: true,
      confidence: null,
      recheck: 'no evidence recorded',
    });
    expect(saved.tags.ingredients).toEqual(['ING-005']);
    expect(saved.tags.roleplays).toEqual(['LAB-002']);
    expect(entries.rows[0]).toMatchObject({
      writtenByUserId: 9,
      writtenByKeyId: 'k2',
      source: 'mcp',
    });
  });

  it('refuses a revision with a missing line or a bad status', async () => {
    const { service } = build();
    await expect(
      service.recordRevision(
        { ...revision, fields: { ...revision.fields, Learned: '' } },
        writer,
      ),
    ).rejects.toThrow(/Learned/);
    await expect(
      service.recordRevision({ ...revision, status: 'great' }, writer),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.recordRevision({ ...revision, status: 'abandoned' }, writer),
    ).rejects.toThrow(/abandoned/);
  });

  it('numbers new lessons per target and recomputes confidence from evidence', async () => {
    const { service } = build();
    const lesson = {
      target: 'ING-005',
      title: 'Open the first secret early',
      fields: {
        Do: 'd',
        Because: 'b',
        From: 'LAB-002-REV4',
        'Seen in': 'LAB-002 0.2.1',
      },
      evidence: [
        { kind: 'run', ref: 'LAB-002-R40', summary: 'opened at turn 4' },
      ],
    };
    const first = await service.recordLesson(lesson, writer);
    const second = await service.recordLesson(lesson, writer);
    expect(first.ref).toBe('ING-005-L1');
    expect(second.ref).toBe('ING-005-L2');
    expect(first.confidence).toBe(0.67);
    // The run dates the evidence, not the moment it was written down.
    expect(first.evidence[0].observedAt).toBe('2026-12-01T00:00:00.000Z');
    const contradicted = await service.addEvidence(
      'ING-005-L1',
      [
        {
          kind: 'variant',
          ref: 'VAR-2',
          supports: false,
          summary: 'no change',
        },
      ],
      writer,
    );
    expect(contradicted.confidence).toBe(0.5);
    expect(contradicted.recheck).toMatch(/contradicted/);
    expect(contradicted.counterEvidence).toHaveLength(1);
  });

  it('retrieves lessons by situation, best match first, without retired ones', async () => {
    const { service } = build();
    const base = {
      fields: {
        Do: 'd',
        Because: 'b',
        From: 'LAB-002-R40',
        'Seen in': 'LAB-002',
      },
    };
    await service.recordLesson(
      {
        ...base,
        target: 'ING-005',
        title: 'about trust',
        tags: { feelings: ['trust'] },
      },
      writer,
    );
    await service.recordLesson(
      { ...base, target: 'ING-004', title: 'about tone' },
      writer,
    );
    await service.recordLesson(
      { ...base, target: 'ING-005', title: 'old', status: 'retired' },
      writer,
    );
    const found = await service.find({
      ingredient: 'ING-005',
      feeling: 'trust',
    });
    expect(found.entries.map((e) => e.title)).toEqual(['about trust']);
  });

  it('stores a variant result as evidence for its revision', async () => {
    const { service } = build();
    await service.recordRevision(revision, writer);
    const result = await service.recordExperiment(
      {
        kind: 'variant',
        subject: 'LAB-002',
        revisionRef: 'LAB-002-REV4',
        verdict:
          'B opened a secret in 14/20 runs vs 6/20: a real difference (p=0.01)',
        runs: 40,
        supports: true,
      },
      writer,
    );
    expect(result).toMatchObject({ ref: 'VAR-1', linkedTo: 'LAB-002-REV4' });
    const entry = await service.read('LAB-002-REV4');
    expect(entry.evidence).toEqual([
      expect.objectContaining({ kind: 'variant', ref: 'VAR-1' }),
    ]);
  });

  it('writes a brief once, and only lists its cases when asked', async () => {
    const { service } = build();
    const brief = {
      code: 'BRIEF-1',
      title: 't',
      brief: 'b',
      heldOutCases: [{ id: 'H1' }],
    };
    await service.saveBrief(brief, writer);
    await expect(service.saveBrief(brief, writer)).rejects.toThrow(
      /written once/,
    );
    expect((await service.listBriefs(false))[0]).not.toHaveProperty(
      'heldOutCases',
    );
    expect((await service.listBriefs(true))[0].heldOutCases).toEqual([
      { id: 'H1' },
    ]);
  });
});
