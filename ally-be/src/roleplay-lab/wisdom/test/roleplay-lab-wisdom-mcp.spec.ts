import { ForbiddenException } from '@nestjs/common';
import { RoleplayLabMcpController } from '../../controller/roleplay-lab-mcp.controller';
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
  const importer = { run: jest.fn().mockResolvedValue({ dryRun: true }) };
  const mcp = new RoleplayLabWisdomMcp(
    ratings as never,
    ledger as never,
    failures as never,
    importer as never,
  );
  return { mcp, ratings, ledger, failures, importer };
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

describe('the Lab MCP with the wisdom tools', () => {
  const fakeRes = () => {
    const res: any = {};
    res.status = jest.fn(() => res);
    res.json = jest.fn(() => res);
    res.end = jest.fn(() => res);
    return res;
  };
  const controllerFor = (scope: 'read' | 'write') => {
    const keys = {
      verify: jest.fn().mockResolvedValue({ id: 'k', ownerId: 3, scope }),
    };
    const wisdom = {
      handles: (name: string) =>
        name === 'find_lab_lessons' || name === 'record_lab_lesson',
      call: jest.fn().mockResolvedValue({ ok: true }),
    };
    const controller = new RoleplayLabMcpController(
      keys as never,
      new RoleplayLabMcpToolsService(
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        wisdom as never,
      ),
    );
    return { controller, wisdom };
  };

  it('lists write tools only to a write-scoped key', async () => {
    for (const scope of ['read', 'write'] as const) {
      const { controller } = controllerFor(scope);
      const res = fakeRes();
      await controller.mcp(
        'Bearer rlk_x',
        { jsonrpc: '2.0', id: 1, method: 'tools/list' },
        res,
      );
      const names = res.json.mock.calls[0][0].result.tools.map(
        (t: any) => t.name,
      );
      expect(names).toContain('find_lab_lessons');
      expect(names.includes('record_lab_lesson')).toBe(scope === 'write');
    }
  });

  it('passes the verified key to a wisdom tool', async () => {
    const { controller, wisdom } = controllerFor('write');
    const res = fakeRes();
    await controller.mcp(
      'Bearer rlk_x',
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'find_lab_lessons', arguments: { skill: 'MS-06' } },
      },
      res,
    );
    expect(wisdom.call).toHaveBeenCalledWith(
      'find_lab_lessons',
      { skill: 'MS-06' },
      { id: 'k', ownerId: 3, scope: 'write' },
    );
    expect(res.json.mock.calls[0][0].result.content[0].text).toBe(
      '{"ok":true}',
    );
  });

  it('answers a refused write as a tool error, not a crash', async () => {
    const { controller, wisdom } = controllerFor('read');
    wisdom.call.mockRejectedValue(
      new ForbiddenException('needs a key with write scope'),
    );
    const res = fakeRes();
    await controller.mcp(
      'Bearer rlk_x',
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'record_lab_lesson', arguments: {} },
      },
      res,
    );
    const result = res.json.mock.calls[0][0].result;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/write scope/);
  });
});
