import 'reflect-metadata';
import { METHOD_METADATA } from '@nestjs/common/constants';
import {
  FEATURE_TOGGLE_KEY,
  FeatureToggleOptions,
} from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ManualAgentAdminController } from '../controller/manual-agent-admin.controller';
import { ManualChatController } from '../controller/manual-chat.controller';
import {
  MANUAL_MCP_INSTRUCTIONS,
  MANUAL_MCP_TOOLS,
  ManualMcpToolsService,
} from '../service/manual-mcp-tools.service';

/** The manual's tools as the one Ally MCP serves them (src/ally-mcp routes each call here). */
function toolsSetup() {
  const pages = {
    getBySlug: jest.fn().mockResolvedValue(null),
    list: jest.fn().mockResolvedValue([]),
  };
  const search = { search: jest.fn().mockResolvedValue([]) };
  const proposals = { create: jest.fn().mockResolvedValue({ id: 'prop-1' }) };
  const tools = new ManualMcpToolsService(
    pages as never,
    search as never,
    proposals as never,
  );
  const call = (name: string, args: Record<string, unknown>) =>
    tools.call(name, args, { keyId: 'key-1', ownerId: 3 });
  return { tools, call, proposals, search };
}

describe('ManualMcpToolsService', () => {
  it('lists read and propose tools only — nothing that edits a page', () => {
    const { tools } = toolsSetup();
    const listed = tools.definitions().map((t) => t.name);
    expect(listed).toEqual([
      'search_manual',
      'read_manual_page',
      'list_manual_pages',
      'propose_manual_change',
    ]);
    expect(
      listed.some((n: string) => /edit|write|create|update|delete/.test(n)),
    ).toBe(false);
    const propose = MANUAL_MCP_TOOLS.find(
      (t) => t.name === 'propose_manual_change',
    )!;
    expect(propose.description).toContain(
      'after changing user-visible behaviour: a screen, label, route, role gate, setting, notification, or limit',
    );
  });

  it('tells a coding agent when to propose and where the trailer goes', () => {
    expect(MANUAL_MCP_INSTRUCTIONS).toMatch(/propose_manual_change/);
    expect(MANUAL_MCP_INSTRUCTIONS).toMatch(/Manual: proposal <id>/);
    expect(MANUAL_MCP_INSTRUCTIONS).toMatch(/Manual: none/);
  });

  it('files a proposal from a coding agent and returns the PR trailer', async () => {
    const { call, proposals } = toolsSetup();
    const result = await call('propose_manual_change', {
      kind: 'edit',
      pageSlug: 'roleplays',
      summary: 'The start button moved.',
    });
    expect(proposals.create).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'edit',
        pageSlug: 'roleplays',
        summary: 'The start button moved.',
        source: 'coding_agent',
        keyId: 'key-1',
        submittedBy: 3,
      }),
    );
    expect(JSON.parse(result.content[0].text)).toEqual({
      ok: true,
      proposalId: 'prop-1',
      trailer: 'Manual: proposal prop-1',
    });
  });

  it('returns a proposal error as an isError tool result, not a crash', async () => {
    const { call, proposals } = toolsSetup();
    proposals.create.mockRejectedValueOnce(
      new Error('The summary: it contains an email address.'),
    );
    const result = await call('propose_manual_change', {
      kind: 'gap',
      summary: 'x',
    });
    expect(result.isError).toBe(true);
  });

  it('returns search snippets as plain text', async () => {
    const { call, search } = toolsSetup();
    search.search.mockResolvedValueOnce([
      {
        slug: 'badges',
        title: 'Badges',
        parentTitle: null,
        snippet: '<mark>&quot;new badge&quot;</mark> &amp; more',
        rank: 1,
      },
    ]);
    const result = await call('search_manual', { query: 'badge' });
    expect(JSON.parse(result.content[0].text)[0].snippet).toBe(
      '"new badge" & more',
    );
  });
});

describe('Agent controllers: every route carries a toggle', () => {
  const handlers = (cls: any) =>
    Object.getOwnPropertyNames(cls.prototype)
      .filter((name) => name !== 'constructor')
      .map((name) => ({ name, fn: cls.prototype[name] }))
      .filter(
        ({ fn }) => Reflect.getMetadata(METHOD_METADATA, fn) !== undefined,
      );

  it.each([
    [ManualChatController, FeatureToggleKey.PRODUCT_MANUAL],
    [ManualAgentAdminController, FeatureToggleKey.PRODUCT_ROADMAP_MANAGE],
  ])('%p', (cls, key) => {
    const routes = handlers(cls);
    expect(routes.length).toBeGreaterThan(0);
    for (const { name, fn } of routes) {
      const options = Reflect.getMetadata(
        FEATURE_TOGGLE_KEY,
        fn,
      ) as FeatureToggleOptions;
      expect({ name, key: options?.featureKey }).toEqual({ name, key });
    }
  });
});
