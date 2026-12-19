import { ForbiddenException } from '@nestjs/common';
import { RoleplayLabMcpToolsService } from '../../service/roleplay-lab-mcp-tools.service';
import {
  RoleplayLabWisdomMcp,
  WISDOM_READ_TOOLS,
  WISDOM_WRITE_TOOLS,
} from '../roleplay-lab-wisdom-mcp';

const build = () => {
  const ratings = {
    goldenLines: jest.fn().mockResolvedValue({ lines: [] }),
    goldSet: jest.fn().mockResolvedValue({}),
    calibration: jest.fn().mockResolvedValue({}),
    staffRatedLines: jest.fn().mockResolvedValue({ lines: [] }),
    recordJudgeVerdicts: jest.fn().mockResolvedValue({ stored: 1 }),
  };
  const ledger = {
    find: jest.fn().mockResolvedValue({ entries: [] }),
    read: jest.fn(),
    revisions: jest.fn(),
    recordRevision: jest.fn().mockResolvedValue({ ref: 'LAB-002-REV4' }),
    recordLesson: jest.fn().mockResolvedValue({ ref: 'ING-005-L1' }),
    addEvidence: jest.fn(),
    recordExperiment: jest.fn().mockResolvedValue({ ref: 'VAR-1' }),
    listExperiments: jest.fn(),
    listBriefs: jest.fn().mockResolvedValue([]),
    saveBrief: jest.fn(),
  };
  const failures = {
    record: jest.fn().mockResolvedValue({ ref: 'FAIL-1' }),
    find: jest.fn(),
    summary: jest.fn(),
    inbox: jest.fn(),
  };
  const briefings = {
    assemble: jest.fn().mockResolvedValue({ briefing: 'BRF-1', lessons: [] }),
    impact: jest.fn().mockResolvedValue([]),
    recordOutcome: jest.fn().mockResolvedValue({ briefing: 'BRF-1' }),
  };
  const curator = { run: jest.fn().mockResolvedValue({ actions: [] }) };
  const playDigest = { digest: jest.fn().mockResolvedValue({ roleplays: [] }) };
  const readAudit = { recent: jest.fn().mockResolvedValue([]) };
  const importer = { run: jest.fn().mockResolvedValue({ dryRun: true }) };
  const mcp = new RoleplayLabWisdomMcp(
    ratings as never,
    ledger as never,
    failures as never,
    importer as never,
    briefings as never,
    curator as never,
    readAudit as never,
    playDigest as never,
  );
  return {
    mcp,
    ratings,
    ledger,
    failures,
    importer,
    briefings,
    curator,
    readAudit,
    playDigest,
  };
};

const reader = { id: 'k1', ownerId: 7, scope: 'read' as const };
const writer = { id: 'k2', ownerId: 9, scope: 'write' as const };

describe('RoleplayLabWisdomMcp', () => {
  it('refuses every write tool to a read-only key', async () => {
    const { mcp, ledger, failures, importer } = build();
    for (const tool of WISDOM_WRITE_TOOLS) {
      await expect(mcp.call(tool.name, {}, reader)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    }
    expect(ledger.recordRevision).not.toHaveBeenCalled();
    expect(ledger.listBriefs).not.toHaveBeenCalled();
    expect(failures.record).not.toHaveBeenCalled();
    expect(importer.run).not.toHaveBeenCalled();
  });

  it('runs the curator as a dry run unless told otherwise, for a write key only', async () => {
    const { mcp, curator } = build();
    await expect(
      mcp.call('run_lab_curator', {}, reader),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await mcp.call('run_lab_curator', {}, writer);
    expect(curator.run).toHaveBeenLastCalledWith(true, {
      userId: 9,
      keyId: 'k2',
    });
    await mcp.call('run_lab_curator', { dryRun: false }, writer);
    expect(curator.run).toHaveBeenLastCalledWith(false, {
      userId: 9,
      keyId: 'k2',
    });
  });

  it('serves the play digest to a read key', async () => {
    const { mcp, playDigest } = build();
    await mcp.call(
      'lab_play_digest',
      { code: 'lab-001', sinceDays: 7 },
      reader,
    );
    expect(playDigest.digest).toHaveBeenCalledWith({
      code: 'LAB-001',
      sinceDays: 7,
    });
  });

  it('shows the read audit to a write key only', async () => {
    const { mcp, readAudit } = build();
    await expect(mcp.call('lab_read_audit', {}, reader)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await mcp.call('lab_read_audit', { limit: 5 }, writer);
    expect(readAudit.recent).toHaveBeenCalledWith(5);
  });

  it('serves the briefing to a read key but takes outcomes only from a write key', async () => {
    const { mcp, briefings } = build();
    await mcp.call('get_lab_briefing', { roleplay: 'lab-002' }, reader);
    expect(briefings.assemble).toHaveBeenCalledWith(
      expect.objectContaining({ roleplay: 'LAB-002' }),
      { userId: 7, keyId: 'k1' },
    );
    await expect(
      mcp.call(
        'record_briefing_outcome',
        { briefing: 'BRF-1', passed: 1, total: 2 },
        reader,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await mcp.call(
      'record_briefing_outcome',
      { briefing: 'BRF-1', passed: 1, total: 2 },
      writer,
    );
    expect(briefings.recordOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ passed: 1, total: 2 }),
    );
  });

  it("records each write under the key's owner and the key", async () => {
    const { mcp, ledger, failures } = build();
    await mcp.call(
      'record_lab_revision',
      {
        ref: 'lab-002-rev4',
        version: '0.2.1',
        status: 'shipped',
        tried: 't',
        because: 'b',
        expected: 'e',
        result: 'r',
        learned: 'l',
      },
      writer,
    );
    expect(ledger.recordRevision).toHaveBeenCalledWith(
      expect.objectContaining({
        ref: 'lab-002-rev4',
        status: 'shipped',
        fields: {
          Tried: 't',
          Because: 'b',
          Expected: 'e',
          Result: 'r',
          Learned: 'l',
        },
      }),
      { userId: 9, keyId: 'k2' },
    );
    await mcp.call(
      'record_lab_failure',
      {
        kind: 'repetitive',
        source: 'longcall',
        sourceRef: 'x',
        code: 'lab-001',
      },
      writer,
    );
    expect(failures.record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'repetitive', roleplayCode: 'LAB-001' }),
      { userId: 9, keyId: 'k2' },
    );
  });

  it('serves read tools to any key', async () => {
    const { mcp, ledger, ratings } = build();
    await mcp.call(
      'find_lab_lessons',
      { ingredient: 'ing-005', feeling: 'Trust' },
      reader,
    );
    expect(ledger.find).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'lesson',
        ingredient: 'ING-005',
        feeling: 'trust',
      }),
    );
    await mcp.call('find_golden_lines', { behaviour: 'ms-06.u1' }, reader);
    expect(ratings.goldenLines).toHaveBeenCalledWith(
      expect.objectContaining({ behaviour: 'MS-06.U1' }),
    );
  });

  it('keeps the held-out briefs behind write scope', () => {
    expect(WISDOM_READ_TOOLS.map((t) => t.name)).not.toContain(
      'list_benchmark_briefs',
    );
    expect(WISDOM_WRITE_TOOLS.map((t) => t.name)).toContain(
      'list_benchmark_briefs',
    );
  });
});

describe('the Lab tools with the wisdom tools', () => {
  const toolsWith = () => {
    const wisdom = {
      handles: (name: string) =>
        name === 'find_lab_lessons' || name === 'record_lab_lesson',
      call: jest.fn().mockResolvedValue({ ok: true }),
    };
    const tools = new RoleplayLabMcpToolsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      wisdom as never,
      { log: jest.fn() } as never,
    );
    return { tools, wisdom };
  };

  it('lists write tools only to a caller with Lab write', () => {
    const { tools } = toolsWith();
    for (const scope of ['read', 'write'] as const) {
      const names = tools.definitions(scope).map((t) => t.name);
      expect(names).toContain('find_lab_lessons');
      expect(names.includes('record_lab_lesson')).toBe(scope === 'write');
    }
  });

  it('passes the caller to a wisdom tool', async () => {
    const { tools, wisdom } = toolsWith();
    const caller = { id: 'k', ownerId: 3, scope: 'write' as const };
    const result = await tools.call(
      'find_lab_lessons',
      { skill: 'MS-06' },
      caller,
    );
    expect(wisdom.call).toHaveBeenCalledWith(
      'find_lab_lessons',
      { skill: 'MS-06' },
      caller,
    );
    expect(result.content[0].text).toBe('{"ok":true}');
  });

  it('answers a refused write as a tool error, not a crash', async () => {
    const { tools, wisdom } = toolsWith();
    wisdom.call.mockRejectedValue(
      new ForbiddenException('needs a key with Lab write'),
    );
    const result = await tools.call(
      'record_lab_lesson',
      {},
      {
        id: 'k',
        ownerId: 3,
        scope: 'read',
      },
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/Lab write/);
  });
});
