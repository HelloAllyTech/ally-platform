import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC_KEY } from 'src/auth/decorators/auth.metadata';
import { BlogAuthoringToolsService } from 'src/blog/service/blog-authoring-tools.service';
import { ContextLibraryMcpToolsService } from 'src/context-library/service/context-library-mcp-tools.service';
import { contextToolDefinitions } from 'src/context-library/service/context-tools.service';
import { MANUAL_MCP_TOOLS } from 'src/product-manual/service/manual-mcp-tools.service';
import { LAB_MCP_TOOLS } from 'src/roleplay-lab/service/roleplay-lab-mcp-tools.service';
import {
  WISDOM_READ_TOOLS,
  WISDOM_WRITE_TOOLS,
} from 'src/roleplay-lab/wisdom/roleplay-lab-wisdom-mcp';
import { AllyMcpToolset } from '../constants/ally-mcp.constants';
import { AllyMcpController } from '../controller/ally-mcp.controller';
import { AllyMcpAdminToolsService } from '../service/ally-mcp-admin-tools.service';
import { AllyMcpRateLimitedException } from '../service/ally-mcp-key.service';
import {
  AllyMcpCaller,
  AllyMcpServerService,
} from '../service/ally-mcp-server.service';

const tool = (name: string) => ({
  name,
  description: name,
  inputSchema: { type: 'object' },
});
const reply = (text: string) => ({ content: [{ type: 'text', text }] });

function stubs() {
  const contextLibrary = {
    definitions: jest.fn(() => [tool('search_context')]),
    call: jest.fn(async () => reply('cl')),
    prompts: jest.fn(() => [{ name: 'planning_context' }]),
    getPrompt: jest.fn(async () => ({ description: 'd', messages: [] })),
  };
  const manual = {
    definitions: jest.fn(() => [tool('search_manual')]),
    call: jest.fn(async () => reply('manual')),
  };
  const lab = {
    definitions: jest.fn((scope: 'read' | 'write') =>
      scope === 'write'
        ? [tool('list_lab_roleplays'), tool('record_lab_lesson')]
        : [tool('list_lab_roleplays')],
    ),
    call: jest.fn(async () => reply('lab')),
  };
  const blog = {
    definitions: jest.fn(() => [tool('create_draft')]),
    call: jest.fn(async () => ({ id: 'post-1' })),
  };
  const admin = {
    definitions: jest.fn((canChange: boolean) =>
      canChange
        ? [tool('admin_read'), tool('admin_change')]
        : [tool('admin_read')],
    ),
    call: jest.fn(async () => reply('admin')),
  };
  const server = new AllyMcpServerService(
    contextLibrary as never,
    manual as never,
    lab as never,
    blog as never,
    admin as never,
  );
  return { server, contextLibrary, manual, lab, blog, admin };
}

const caller = (
  toolsets: AllyMcpToolset[],
  extra: Partial<AllyMcpCaller> = {},
): AllyMcpCaller => ({
  keyId: 'k1',
  ownerId: 3,
  labWrite: false,
  adminWrite: false,
  keyCreatedAt: new Date('2026-12-01T00:00:00Z'),
  toolsets: new Set(toolsets),
  keyToolsets: new Set(toolsets),
  ...extra,
});

const ALL = Object.values(AllyMcpToolset);
const call = (name: string, args: Record<string, unknown> = {}) => ({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name, arguments: args },
});

describe('AllyMcpServerService', () => {
  it('lists only the tools of tool sets the caller can use', async () => {
    const { server } = stubs();
    const listed = (await server.handle(
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      caller([AllyMcpToolset.CONTEXT_LIBRARY, AllyMcpToolset.BLOG]),
    )) as any;
    expect(listed.result.tools.map((t: any) => t.name)).toEqual([
      'search_context',
      'create_draft',
    ]);
  });

  it('offers the Lab’s write tools only to a key with Lab write access', async () => {
    const { server } = stubs();
    const names = async (labWrite: boolean) =>
      (
        (await server.handle(
          { jsonrpc: '2.0', id: 1, method: 'tools/list' },
          caller([AllyMcpToolset.ROLEPLAY_LAB], { labWrite }),
        )) as any
      ).result.tools.map((t: any) => t.name);
    expect(await names(false)).toEqual(['list_lab_roleplays']);
    expect(await names(true)).toEqual([
      'list_lab_roleplays',
      'record_lab_lesson',
    ]);
  });

  it('routes each call to its tool set, through its own module’s tools service', async () => {
    const { server, contextLibrary, manual, lab, blog } = stubs();
    const who = caller(ALL, { labWrite: true });
    await server.handle(call('search_context', { queries: ['x'] }), who);
    expect(contextLibrary.call).toHaveBeenCalledWith(
      'search_context',
      { queries: ['x'] },
      'mcp:k1',
    );
    await server.handle(call('search_manual'), who);
    expect(manual.call).toHaveBeenCalledWith(
      'search_manual',
      {},
      { keyId: 'k1', ownerId: 3 },
    );
    await server.handle(call('record_lab_lesson'), who);
    expect(lab.call).toHaveBeenCalledWith(
      'record_lab_lesson',
      {},
      { id: 'k1', ownerId: 3, scope: 'write' },
    );
    const drafted = (await server.handle(call('create_draft'), who)) as any;
    expect(blog.call).toHaveBeenCalledWith('create_draft', {}, 3);
    expect(JSON.parse(drafted.result.content[0].text)).toEqual({
      id: 'post-1',
    });
  });

  it('offers admin_change only to a key that can make changes', async () => {
    const { server } = stubs();
    const names = async (adminWrite: boolean) =>
      (
        (await server.handle(
          { jsonrpc: '2.0', id: 1, method: 'tools/list' },
          caller([AllyMcpToolset.ADMIN], { adminWrite }),
        )) as any
      ).result.tools.map((t: any) => t.name);
    expect(await names(false)).toEqual(['admin_read']);
    expect(await names(true)).toEqual(['admin_read', 'admin_change']);
  });

  it('hands an admin call who is calling, and whether the key may change things', async () => {
    const { server, admin } = stubs();
    const who = caller([AllyMcpToolset.ADMIN], { adminWrite: true });
    await server.handle(call('admin_read', { path: '/v1/users/me' }), who);
    expect(admin.call).toHaveBeenCalledWith(
      'admin_read',
      { path: '/v1/users/me' },
      {
        keyId: 'k1',
        ownerId: 3,
        adminWrite: true,
        keyCreatedAt: who.keyCreatedAt,
      },
    );
  });

  it('refuses the admin tools to a key that does not carry them', async () => {
    const { server, admin } = stubs();
    const refused = (await server.handle(
      call('admin_read', { path: '/v1/users/me' }),
      caller([AllyMcpToolset.CONTEXT_LIBRARY]),
    )) as any;
    expect(refused.result.isError).toBe(true);
    expect(refused.result.content[0].text).toContain('Ally admin');
    expect(admin.call).not.toHaveBeenCalled();
  });

  it('says why a tool is refused, and never calls it', async () => {
    const { server, blog, manual } = stubs();
    const notOnKey = (await server.handle(
      call('create_draft'),
      caller([AllyMcpToolset.CONTEXT_LIBRARY]),
    )) as any;
    expect(notOnKey.result.isError).toBe(true);
    expect(notOnKey.result.content[0].text).toContain(
      'does not carry the Blog tools',
    );
    const lost = (await server.handle(
      call('search_manual'),
      caller([AllyMcpToolset.BLOG], {
        keyToolsets: new Set([
          AllyMcpToolset.BLOG,
          AllyMcpToolset.PRODUCT_MANUAL,
        ]),
      }),
    )) as any;
    expect(lost.result.content[0].text).toContain(
      'no longer has access to the Product Manual',
    );
    const unknown = (await server.handle(call('rm_rf'), caller(ALL))) as any;
    expect(unknown.result.content[0].text).toBe('Unknown tool "rm_rf"');
    expect(blog.call).not.toHaveBeenCalled();
    expect(manual.call).not.toHaveBeenCalled();
  });

  it('turns a tool that throws into an error the agent can read', async () => {
    const { server, blog } = stubs();
    blog.call.mockRejectedValue(new Error('A title is required.'));
    const failed = (await server.handle(
      call('create_draft'),
      caller(ALL),
    )) as any;
    expect(failed.result).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'A title is required.' }],
    });
  });

  it('serves the planning prompt only with the Context Library', async () => {
    const { server } = stubs();
    const list = async (toolsets: AllyMcpToolset[]) =>
      (
        (await server.handle(
          { jsonrpc: '2.0', id: 1, method: 'prompts/list' },
          caller(toolsets),
        )) as any
      ).result.prompts;
    expect(await list([AllyMcpToolset.CONTEXT_LIBRARY])).toHaveLength(1);
    expect(await list([AllyMcpToolset.BLOG])).toEqual([]);
    const got = (await server.handle(
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'prompts/get',
        params: { name: 'planning_context' },
      },
      caller([AllyMcpToolset.BLOG]),
    )) as any;
    expect(got.error.code).toBe(-32602);
  });

  it('names its tool sets when Claude Code connects, and ignores notifications', async () => {
    const { server } = stubs();
    const init = (await server.handle(
      { jsonrpc: '2.0', id: 1, method: 'initialize' },
      caller([AllyMcpToolset.ROLEPLAY_LAB, AllyMcpToolset.BLOG]),
    )) as any;
    expect(init.result.serverInfo.name).toBe('ally');
    expect(init.result.instructions).toMatch(
      /^Ally's tools for coding agents: Roleplay Lab, Blog\./,
    );
    expect(
      await server.handle(
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        caller(ALL),
      ),
    ).toBeNull();
  });
});

describe('every tool set together', () => {
  it('never share a tool name, so one server can carry them all', () => {
    const contextLibrary = new ContextLibraryMcpToolsService(
      { definitions: contextToolDefinitions } as never,
      {} as never,
    ).definitions();
    const blog = new BlogAuthoringToolsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ).definitions();
    const admin = new AllyMcpAdminToolsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ).definitions(true);
    const names = [
      ...contextLibrary,
      ...MANUAL_MCP_TOOLS,
      ...LAB_MCP_TOOLS,
      ...WISDOM_READ_TOOLS,
      ...WISDOM_WRITE_TOOLS,
      ...blog,
      ...admin,
    ].map((t) => t.name);
    expect(names.length).toBeGreaterThan(40);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('AllyMcpController', () => {
  const res = () => {
    const r: any = {};
    r.status = jest.fn(() => r);
    r.json = jest.fn(() => r);
    r.end = jest.fn(() => r);
    return r;
  };
  const build = (
    available: AllyMcpToolset[],
    verify: () => Promise<any> = async () => ({
      id: 'k1',
      ownerId: 3,
      toolsets: ['context_library', 'blog'],
      labWrite: false,
    }),
  ) => {
    const keys = { verify: jest.fn(verify) };
    const access = {
      availableToolsets: jest.fn().mockResolvedValue(new Set(available)),
    };
    const server = { handle: jest.fn(async () => ({ result: {} })) };
    const controller = new AllyMcpController(
      keys as never,
      access as never,
      server as never,
    );
    return { controller, server };
  };

  it('checks its own key on the MCP route; the key routes need a signed-in admin', () => {
    const proto = AllyMcpController.prototype;
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto.mcp)).toBe(true);
    for (const route of [
      proto.toolsets,
      proto.listKeys,
      proto.createKey,
      proto.revokeKey,
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, route)?.length).toBe(2);
    }
  });

  it('hands the server only the key’s tool sets its owner can still use', async () => {
    const { controller, server } = build([
      AllyMcpToolset.CONTEXT_LIBRARY,
      AllyMcpToolset.ROLEPLAY_LAB,
    ]);
    await controller.mcp(
      'Bearer amk_good',
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      res(),
    );
    const handed = (server.handle.mock.calls[0] as any)[1] as AllyMcpCaller;
    expect([...handed.toolsets]).toEqual(['context_library']);
    expect([...handed.keyToolsets]).toEqual(['context_library', 'blog']);
  });

  it('turns the key away once its owner can use none of its tools', async () => {
    const { controller, server } = build([AllyMcpToolset.ROLEPLAY_LAB]);
    const r = res();
    await controller.mcp(
      'Bearer amk_good',
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      r,
    );
    expect(r.status).toHaveBeenCalledWith(401);
    expect(server.handle).not.toHaveBeenCalled();
  });

  it('answers 429 when the key is over its limit, 401 for a bad key', async () => {
    for (const [error, status] of [
      [new AllyMcpRateLimitedException(), 429],
      [new Error('nope'), 401],
    ] as const) {
      const { controller } = build([AllyMcpToolset.BLOG], async () => {
        throw error;
      });
      const r = res();
      await controller.mcp('Bearer amk_x', { method: 'ping', id: 1 }, r);
      expect(r.status).toHaveBeenCalledWith(status);
    }
  });

  it('answers a batch as a batch, and notifications alone with 202', async () => {
    const { controller, server } = build([AllyMcpToolset.BLOG]);
    const batch = res();
    await controller.mcp(
      'Bearer amk_good',
      [
        { jsonrpc: '2.0', id: 1, method: 'ping' },
        { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      ],
      batch,
    );
    expect(batch.json.mock.calls[0][0]).toHaveLength(2);
    server.handle.mockResolvedValue(null as never);
    const quiet = res();
    await controller.mcp(
      'Bearer amk_good',
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      quiet,
    );
    expect(quiet.status).toHaveBeenCalledWith(202);
  });
});
