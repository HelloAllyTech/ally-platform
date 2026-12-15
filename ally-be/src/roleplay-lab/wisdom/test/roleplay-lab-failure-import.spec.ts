import { ServiceUnavailableException } from '@nestjs/common';
import { RoleplayLabFailureService } from '../service/roleplay-lab-failure.service';
import {
  RoleplayLabWisdomImportService,
  citedEvidence,
} from '../service/roleplay-lab-wisdom-import.service';

describe('RoleplayLabFailureService', () => {
  const build = () => {
    const failures = {
      findOneBy: jest.fn().mockResolvedValue(null),
      insert: jest.fn().mockResolvedValue({ identifiers: [{ id: 'f1' }] }),
      findOneByOrFail: jest.fn().mockResolvedValue({
        id: 'f1',
        number: 5,
        kind: 'repetitive',
        source: 'longcall',
        sourceRef: 'r',
        roleplayCode: 'LAB-001',
        roleplayVersion: '0.3.0',
        runRef: null,
        seq: null,
        ingredients: ['ING-026'],
        quote: '',
        detail: '',
        situation: null,
        createdAt: new Date('2026-12-10T00:00:00Z'),
      }),
      update: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      delete: jest.fn(),
    };
    const runs = {
      findOneBy: jest.fn(),
      find: jest.fn().mockResolvedValue([
        {
          id: 'r1',
          runNumber: 3,
          roleplayCode: 'LAB-001',
          roleplayVersion: '0.3.0',
        },
      ]),
    };
    const feedback = { find: jest.fn().mockResolvedValue([]) };
    const comments = { find: jest.fn().mockResolvedValue([]) };
    const service = new RoleplayLabFailureService(
      failures as never,
      runs as never,
      feedback as never,
      comments as never,
    );
    return { service, failures, feedback, comments };
  };

  it('records a failure once per source, in the shared taxonomy', async () => {
    const { service, failures } = build();
    const made = await service.record(
      {
        kind: 'repetitive',
        source: 'longcall',
        sourceRef: 'r',
        roleplayCode: 'LAB-001',
        ingredients: ['ING-026@1.0.0'],
      },
      { userId: 9, keyId: 'k2' },
    );
    expect(made).toMatchObject({ ref: 'FAIL-5', created: true });
    expect(failures.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        ingredients: ['ING-026'],
        writtenByKeyId: 'k2',
      }),
    );
    await expect(
      service.record(
        { kind: 'boring', source: 'manual', sourceRef: 'x' },
        { userId: 1, keyId: null },
      ),
    ).rejects.toThrow(/kind must be one of/);
    failures.findOneBy.mockResolvedValue(await failures.findOneByOrFail());
    const again = await service.record(
      { kind: 'repetitive', source: 'longcall', sourceRef: 'r' },
      { userId: 9, keyId: 'k2' },
    );
    expect(again.created).toBe(false);
    expect(failures.insert).toHaveBeenCalledTimes(1);
  });

  it('puts unclassified feedback and comments in the inbox, oldest first', async () => {
    const { service, failures, feedback, comments } = build();
    feedback.find.mockResolvedValue([
      {
        id: 'fb1',
        runId: 'r1',
        rating: 2,
        whatWorked: '',
        whatToChange: 'too chatty',
        createdAt: new Date('2026-12-02'),
      },
      {
        id: 'fb2',
        runId: 'r1',
        rating: 4,
        whatWorked: '',
        whatToChange: 'fine',
        createdAt: new Date('2026-12-03'),
      },
    ]);
    comments.find.mockResolvedValue([
      {
        id: 'c1',
        runId: 'r1',
        startSeq: 3,
        speaker: 'character',
        quote: 'q',
        body: 'nobody talks like that',
        createdAt: new Date('2026-12-01'),
      },
    ]);
    failures.find.mockResolvedValue([{ sourceRef: 'feedback:fb2' }]);
    const inbox = await service.inbox();
    expect(inbox.waiting).toBe(2);
    expect(inbox.items.map((i) => i.sourceRef)).toEqual([
      'comment:c1',
      'feedback:fb1',
    ]);
    expect(inbox.items[0]).toMatchObject({
      run: 'LAB-001-R3',
      version: '0.3.0',
    });
  });
});

describe('RoleplayLabWisdomImportService', () => {
  const build = (existing: Array<{ ref: string; source: string }> = []) => {
    const ai = {
      exportRoleplayLabWisdom: jest.fn().mockResolvedValue({
        revisions: [
          {
            ref: 'LAB-002-REV1',
            target: 'LAB-002',
            version: '0.1.0',
            status: 'shipped',
            fields: {
              Tried: 't',
              Because: 'see LAB-002-R3',
              Expected: 'e',
              Result: 'r',
              Learned: 'l',
            },
          },
          {
            ref: 'LAB-002-REV2',
            target: 'LAB-002',
            version: '0.2.0',
            status: 'kept',
            fields: {
              Tried: 't',
              Because: 'b',
              Expected: 'e',
              Result: 'r',
              Learned: 'l',
            },
          },
        ],
        lessons: [
          {
            target: 'ING-005',
            index: 1,
            title: 'Open early',
            fields: {
              Do: 'd',
              Because: 'b',
              From: 'LAB-002-REV1 and LAB-002-R3',
              'Seen in': 'LAB-002',
            },
          },
        ],
      }),
    };
    const ledger = {
      recordRevision: jest.fn().mockResolvedValue({}),
      recordLesson: jest.fn().mockResolvedValue({}),
    };
    const entries = { find: jest.fn().mockResolvedValue(existing) };
    const service = new RoleplayLabWisdomImportService(
      ai as never,
      ledger as never,
      entries as never,
    );
    return { service, ai, ledger };
  };
  const writer = { userId: 9, keyId: 'k2' };

  it('imports from the worker, with the evidence the text cites', async () => {
    const { service, ledger } = build();
    const report = await service.run(writer);
    expect(report.revisions.created).toBe(2);
    expect(report.lessons.created).toBe(1);
    expect(ledger.recordRevision).toHaveBeenCalledWith(
      expect.objectContaining({
        ref: 'LAB-002-REV1',
        evidence: [expect.objectContaining({ kind: 'run', ref: 'LAB-002-R3' })],
      }),
      writer,
      'import',
    );
    expect(ledger.recordLesson).toHaveBeenCalledWith(
      expect.objectContaining({
        ref: 'ING-005-L1',
        evidence: citedEvidence('LAB-002-REV1 and LAB-002-R3'),
      }),
      writer,
      'import',
    );
  });

  it('is idempotent and never overwrites what was written since', async () => {
    const { service, ledger } = build([
      { ref: 'LAB-002-REV1', source: 'import' },
      { ref: 'LAB-002-REV2', source: 'mcp' },
    ]);
    const report = await service.run(writer);
    expect(report.revisions).toMatchObject({
      created: 0,
      refreshed: 1,
      keptNewer: 1,
    });
    // A refresh adds no evidence a second time.
    expect(ledger.recordRevision).toHaveBeenCalledWith(
      expect.objectContaining({ ref: 'LAB-002-REV1', evidence: [] }),
      writer,
      'import',
    );
    expect(ledger.recordRevision).toHaveBeenCalledTimes(1);
  });

  it('writes nothing on a dry run', async () => {
    const { service, ledger } = build();
    const report = await service.run(writer, { dryRun: true });
    expect(report).toMatchObject({ dryRun: true, revisions: { created: 2 } });
    expect(ledger.recordRevision).not.toHaveBeenCalled();
  });

  it('says the worker is unreachable rather than importing nothing', async () => {
    const { service, ai } = build();
    ai.exportRoleplayLabWisdom.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(service.run(writer)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
