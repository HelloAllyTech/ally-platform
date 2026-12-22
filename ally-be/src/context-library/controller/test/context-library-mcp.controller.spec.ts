import {
  ContextLibraryMcpController,
  MCP_SERVICE_SESSION,
  RETIRED_READER_KEY_MESSAGE,
  isServiceKey,
} from '../context-library-mcp.controller';
import { ContextLibraryMcpToolsService } from '../../service/context-library-mcp-tools.service';

function build(apiKey = 'service-key') {
  const tools = {
    definitions: jest.fn(() => []),
    runSearch: jest.fn(async () => ({ modelResult: { results: [] } })),
    runGet: jest.fn(),
  };
  const access = {
    grantedCollections: jest.fn(async () => []),
    resolve: jest.fn(async () => ({ denied: [] })),
  };
  const controller = new ContextLibraryMcpController(
    new ContextLibraryMcpToolsService(tools as any, access as any),
    { apiKey } as any,
  );
  const res = () => {
    const r: any = {};
    r.status = jest.fn(() => r);
    r.json = jest.fn(() => r);
    r.end = jest.fn(() => r);
    return r;
  };
  const search = {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'search_context', arguments: { queries: ['empty state'] } },
  };
  return { controller, tools, res, search };
}

const errorMessage = (r: any) => r.json.mock.calls[0][0].error.message;

describe('ContextLibraryMcpController authentication', () => {
  it('compares the service key in constant time and refuses an unset one', () => {
    expect(isServiceKey('abc', 'abc')).toBe(true);
    expect(isServiceKey('abd', 'abc')).toBe(false);
    expect(isServiceKey('abc-longer', 'abc')).toBe(false);
    expect(isServiceKey('', '')).toBe(false);
    expect(isServiceKey(undefined, 'abc')).toBe(false);
    expect(isServiceKey(['abc'], 'abc')).toBe(false);
  });

  it('accepts the service key as the mcp_dev use case, under one session id', async () => {
    const { controller, tools, res, search } = build();
    const r = res();
    await controller.mcp(undefined, 'service-key', search, r);
    expect(r.status).not.toHaveBeenCalledWith(401);
    expect(tools.runSearch).toHaveBeenCalledWith(
      'mcp_dev',
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ sessionId: MCP_SERVICE_SESSION }),
    );
  });

  it('refuses a wrong service key, and any service key when none is configured', async () => {
    for (const [configured, presented] of [
      ['service-key', 'nope'],
      ['', ''],
    ]) {
      const { controller, tools, res, search } = build(configured);
      const r = res();
      await controller.mcp(undefined, presented, search, r);
      expect(r.status).toHaveBeenCalledWith(401);
      expect(errorMessage(r)).toBe('Invalid API key');
      expect(tools.runSearch).not.toHaveBeenCalled();
    }
  });

  it('turns a personal key away and says where the Ally MCP key is made', async () => {
    const { controller, tools, res, search } = build();
    const r = res();
    await controller.mcp('Bearer clr_old', undefined, search, r);
    expect(r.status).toHaveBeenCalledWith(401);
    expect(errorMessage(r)).toBe(RETIRED_READER_KEY_MESSAGE);
    expect(RETIRED_READER_KEY_MESSAGE).toMatch(
      /profile menu → Connect Claude Code/,
    );
    expect(tools.runSearch).not.toHaveBeenCalled();
  });

  it('says the same when no key is sent at all', async () => {
    const { controller, res, search } = build();
    const r = res();
    await controller.mcp(undefined, undefined, search, r);
    expect(r.status).toHaveBeenCalledWith(401);
    expect(errorMessage(r)).toBe(RETIRED_READER_KEY_MESSAGE);
  });
});
