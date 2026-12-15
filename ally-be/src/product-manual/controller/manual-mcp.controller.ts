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
import {
  MANUAL_MCP_INSTRUCTIONS,
  ManualMcpToolsService,
} from '../service/manual-mcp-tools.service';
import { ManualAgentKeyService } from '../service/manual-agent-key.service';
import type { ManualAgentKey } from '../entity/manual-agent-key.entity';

/** Kept here for existing imports; the list lives with the tools. */
export { MANUAL_MCP_TOOLS } from '../service/manual-mcp-tools.service';

const PROTOCOL_VERSION = '2025-06-18';

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
}

/**
 * The Product Manual as an MCP server for coding agents (docs/product-manual.md → Proposal MCP).
 * Stateless JSON-RPC over one POST, like the Context Library's MCP: `initialize`, `ping`,
 * `tools/list`, `tools/call`, batches, notifications → 202.
 *
 * The one route in the manual without a feature toggle: a coding agent has no admin session. It is
 * `@Public()` (no JWT) and verifies its own `Bearer pmk_…` key, rate limited per key.
 */
@ApiTags('Product Manual — MCP')
@Controller({ path: 'product-manual', version: '1' })
export class ManualMcpController {
  constructor(
    private readonly keys: ManualAgentKeyService,
    private readonly tools: ManualMcpToolsService,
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
    let key: ManualAgentKey;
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

  private async handle(request: JsonRpcRequest, key: ManualAgentKey) {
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
          serverInfo: { name: 'ally-product-manual', version: '1.0.0' },
          instructions: MANUAL_MCP_INSTRUCTIONS,
        });
      case 'ping':
        return ok({});
      case 'tools/list':
        return ok({ tools: this.tools.definitions() });
      case 'tools/call':
        return ok(
          await this.tools.call(
            String(request.params?.name ?? ''),
            request.params?.arguments ?? {},
            { keyId: key.id, ownerId: key.ownerId },
          ),
        );
      default:
        return fail(-32601, `Method not found: ${request?.method}`);
    }
  }
}
