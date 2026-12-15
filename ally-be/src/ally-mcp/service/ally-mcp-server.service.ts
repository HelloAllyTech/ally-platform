import { Injectable } from '@nestjs/common';
import {
  BLOG_AUTHORING_MCP_INSTRUCTIONS,
  BlogAuthoringToolsService,
} from 'src/blog/service/blog-authoring-tools.service';
import type {
  McpToolDefinition,
  McpToolResult,
} from 'src/common/type/mcp.type';
import {
  CONTEXT_LIBRARY_MCP_INSTRUCTIONS,
  ContextLibraryMcpToolsService,
} from 'src/context-library/service/context-library-mcp-tools.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  MANUAL_MCP_INSTRUCTIONS,
  ManualMcpToolsService,
} from 'src/product-manual/service/manual-mcp-tools.service';
import {
  ROLEPLAY_LAB_MCP_INSTRUCTIONS,
  RoleplayLabMcpToolsService,
} from 'src/roleplay-lab/service/roleplay-lab-mcp-tools.service';
import {
  ALLY_MCP_TOOLSET_GATES,
  AllyMcpToolset,
} from '../constants/ally-mcp.constants';
import {
  ALLY_ADMIN_MCP_INSTRUCTIONS,
  AllyMcpAdminToolsService,
} from './ally-mcp-admin-tools.service';

export const ALLY_MCP_PROTOCOL_VERSION = '2025-06-18';

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
}

/** The caller, once its key is verified: who it acts as and which tool sets work right now. */
export interface AllyMcpCaller {
  keyId: string;
  ownerId: number;
  labWrite: boolean;
  /** The admin tool set may change things, not only read. */
  adminWrite: boolean;
  /** When the key was made. */
  keyCreatedAt: Date;
  /** The key's tool sets that its owner still passes the gate for. */
  toolsets: ReadonlySet<AllyMcpToolset>;
  /** The key's tool sets, whether or not they still work: to explain a refusal. */
  keyToolsets: ReadonlySet<AllyMcpToolset>;
}

interface Toolset {
  id: AllyMcpToolset;
  instructions: string;
  definitions(caller: AllyMcpCaller | null): McpToolDefinition[];
  call(
    name: string,
    args: Record<string, any>,
    caller: AllyMcpCaller,
  ): Promise<McpToolResult>;
}

const asText = (value: unknown): McpToolResult => ({
  content: [
    {
      type: 'text',
      text: typeof value === 'string' ? value : JSON.stringify(value, null, 2),
    },
  ],
});

const refusal = (message: string): McpToolResult => ({
  ...asText(message),
  isError: true,
});

const nameOf = (id: AllyMcpToolset) =>
  ALLY_MCP_TOOLSET_GATES.find((g) => g.id === id)?.name ?? id;

/**
 * The one Ally MCP: every tool set a key carries, behind one server and one key. The tools, their
 * names and their answers are exactly those of each tool set's own server; this only decides which
 * of them a caller sees, and routes each call to its tool set. Stateless JSON-RPC, like the others.
 */
@Injectable()
export class AllyMcpServerService {
  private readonly logger = LoggerService.getInstance(
    AllyMcpServerService.name,
  );
  private readonly toolsets: Toolset[];

  constructor(
    private readonly contextLibrary: ContextLibraryMcpToolsService,
    manual: ManualMcpToolsService,
    lab: RoleplayLabMcpToolsService,
    blog: BlogAuthoringToolsService,
    admin: AllyMcpAdminToolsService,
  ) {
    this.toolsets = [
      {
        id: AllyMcpToolset.CONTEXT_LIBRARY,
        instructions: CONTEXT_LIBRARY_MCP_INSTRUCTIONS,
        definitions: () => contextLibrary.definitions(),
        call: (name, args, caller) =>
          contextLibrary.call(name, args, `mcp:${caller.keyId}`),
      },
      {
        id: AllyMcpToolset.PRODUCT_MANUAL,
        instructions: MANUAL_MCP_INSTRUCTIONS,
        definitions: () => manual.definitions(),
        call: (name, args, caller) =>
          manual.call(name, args, {
            keyId: caller.keyId,
            ownerId: caller.ownerId,
          }),
      },
      {
        id: AllyMcpToolset.ROLEPLAY_LAB,
        instructions: ROLEPLAY_LAB_MCP_INSTRUCTIONS,
        // Without a caller (the name index), every tool the Lab has.
        definitions: (caller) =>
          lab.definitions(caller && !caller.labWrite ? 'read' : 'write'),
        call: (name, args, caller) =>
          lab.call(name, args, {
            id: caller.keyId,
            ownerId: caller.ownerId,
            scope: caller.labWrite ? 'write' : 'read',
          }),
      },
      {
        id: AllyMcpToolset.BLOG,
        instructions: BLOG_AUTHORING_MCP_INSTRUCTIONS,
        definitions: () => blog.definitions(),
        call: async (name, args, caller) =>
          asText(await blog.call(name, args, caller.ownerId)),
      },
      {
        id: AllyMcpToolset.ADMIN,
        instructions: ALLY_ADMIN_MCP_INSTRUCTIONS,
        // Without a caller (the name index), every admin tool, admin_change included.
        definitions: (caller) =>
          admin.definitions(caller ? caller.adminWrite : true),
        call: (name, args, caller) =>
          admin.call(name, args, {
            keyId: caller.keyId,
            ownerId: caller.ownerId,
            adminWrite: caller.adminWrite,
            keyCreatedAt: caller.keyCreatedAt,
          }),
      },
    ];
  }

  /** One JSON-RPC request's reply; null for a notification. */
  async handle(request: JsonRpcRequest, caller: AllyMcpCaller) {
    const id = request?.id ?? null;
    const ok = (result: unknown) => ({ jsonrpc: '2.0', id, result });
    const fail = (code: number, message: string) => ({
      jsonrpc: '2.0',
      id,
      error: { code, message },
    });
    if (id === null && request?.method?.startsWith('notifications/'))
      return null;

    const active = this.toolsets.filter((t) => caller.toolsets.has(t.id));
    const withPrompts = caller.toolsets.has(AllyMcpToolset.CONTEXT_LIBRARY);

    switch (request?.method) {
      case 'initialize':
        return ok({
          protocolVersion:
            request.params?.protocolVersion ?? ALLY_MCP_PROTOCOL_VERSION,
          capabilities: { tools: {}, prompts: {} },
          serverInfo: { name: 'ally', version: '1.0.0' },
          instructions: [
            `Ally's tools for coding agents: ${active.map((t) => nameOf(t.id)).join(', ') || 'none'}.`,
            ...active.map((t) => `${nameOf(t.id)}: ${t.instructions}`),
          ].join('\n\n'),
        });
      case 'ping':
        return ok({});
      case 'tools/list':
        return ok({ tools: active.flatMap((t) => t.definitions(caller)) });
      case 'tools/call':
        return ok(
          await this.callTool(
            String(request.params?.name ?? ''),
            request.params?.arguments ?? {},
            caller,
          ),
        );
      case 'prompts/list':
        return ok({
          prompts: withPrompts ? this.contextLibrary.prompts() : [],
        });
      case 'prompts/get': {
        if (!withPrompts) return fail(-32602, 'Unknown prompt');
        const prompt = await this.contextLibrary.getPrompt(
          String(request.params?.name ?? ''),
          request.params?.arguments ?? {},
          `mcp:${caller.keyId}`,
        );
        return typeof prompt === 'string' ? fail(-32602, prompt) : ok(prompt);
      }
      default:
        return fail(-32601, `Method not found: ${request?.method}`);
    }
  }

  /** Which tool set a tool belongs to, among every tool any key could see. */
  toolsetOf(name: string): AllyMcpToolset | null {
    return (
      this.toolsets.find((t) =>
        t.definitions(null).some((d) => d.name === name),
      )?.id ?? null
    );
  }

  private async callTool(
    name: string,
    args: Record<string, any>,
    caller: AllyMcpCaller,
  ): Promise<McpToolResult> {
    const owner = this.toolsetOf(name);
    if (!owner) return refusal(`Unknown tool "${name}"`);
    if (!caller.keyToolsets.has(owner)) {
      return refusal(
        `This key does not carry the ${nameOf(owner)} tools. Make a key that does in Ally admin: your profile menu → Connect Claude Code.`,
      );
    }
    if (!caller.toolsets.has(owner)) {
      return refusal(
        `The person who made this key no longer has access to the ${nameOf(owner)}.`,
      );
    }
    const toolset = this.toolsets.find((t) => t.id === owner)!;
    try {
      return await toolset.call(name, args, caller);
    } catch (error) {
      // A tool failure is a result the agent can read and fix, not a protocol error.
      const message = (error as Error)?.message || 'The tool call failed.';
      this.logger.warn(`[ALLY_MCP] ${name} failed: ${message}`);
      return refusal(message);
    }
  }
}
