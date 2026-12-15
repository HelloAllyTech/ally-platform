import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpException,
  Post,
  Res,
} from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from 'src/auth/decorators/auth.metadata';
import { RoleplayLabAgentKeyService } from '../service/roleplay-lab-agent-key.service';
import {
  ROLEPLAY_LAB_MCP_INSTRUCTIONS,
  RoleplayLabMcpToolsService,
} from '../service/roleplay-lab-mcp-tools.service';
import { RoleplayLabAgentKey } from '../entity/roleplay-lab-agent-key.entity';

/** Kept here for existing imports; the list lives with the tools. */
export { LAB_MCP_TOOLS } from '../service/roleplay-lab-mcp-tools.service';

const PROTOCOL_VERSION = '2025-06-18';

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
}

/**
 * The Roleplay Lab as an MCP server for Claude Code (ally-ai-learn/docs/roleplay-lab.md → Runs and
 * feedback). Stateless JSON-RPC over one POST, like the Product Manual's: `initialize`, `ping`,
 * `tools/list`, `tools/call`, batches, notifications → 202. `@Public()` (no JWT): it verifies its
 * own `Bearer rlk_…` key, whose owner must still hold the Roleplay Lab toggle; rate limited per key.
 */
@ApiTags('Roleplay Lab — MCP')
@Controller({ path: 'roleplay-lab', version: '1' })
export class RoleplayLabMcpController {
  constructor(
    private readonly keys: RoleplayLabAgentKeyService,
    private readonly tools: RoleplayLabMcpToolsService,
  ) {}

  @Public()
  @Post('mcp')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async mcp(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: JsonRpcRequest | JsonRpcRequest[],
    @Res() res: Response,
  ): Promise<void> {
    let key: RoleplayLabAgentKey;
    try {
      key = await this.keys.verify(authorization);
    } catch (error) {
      const status = error instanceof HttpException ? error.getStatus() : 401;
      res.status(status === 429 ? 429 : 401).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: (error as Error).message },
      });
      return;
    }
    const requests = Array.isArray(body) ? body : [body];
    const replies: unknown[] = [];
    for (const request of requests) {
      const reply = await this.handle(request, key);
      if (reply) replies.push(reply);
    }
    if (!replies.length) {
      res.status(202).end();
      return;
    }
    res.json(Array.isArray(body) ? replies : replies[0]);
  }

  private async handle(request: JsonRpcRequest, key: RoleplayLabAgentKey) {
    const id = request?.id ?? null;
    const ok = (result: unknown) => ({ jsonrpc: '2.0', id, result });
    const fail = (code: number, message: string) => ({
      jsonrpc: '2.0',
      id,
      error: { code, message },
    });
    if (id === null && request?.method?.startsWith('notifications/'))
      return null;

    switch (request?.method) {
      case 'initialize':
        return ok({
          protocolVersion: request.params?.protocolVersion ?? PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: 'ally-roleplay-lab', version: '1.0.0' },
          instructions: ROLEPLAY_LAB_MCP_INSTRUCTIONS,
        });
      case 'ping':
        return ok({});
      case 'tools/list':
        // A read-only key is not offered tools it cannot use.
        return ok({ tools: this.tools.definitions(key.scope) });
      case 'tools/call':
        return ok(
          await this.tools.call(
            String(request.params?.name ?? ''),
            request.params?.arguments ?? {},
            key,
          ),
        );
      default:
        return fail(-32601, `Method not found: ${request?.method}`);
    }
  }
}
