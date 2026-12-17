import { Body, Controller, Headers, HttpCode, Post, Res } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { isServiceKey } from 'src/common/util/service-key';
import { AppConfigService } from 'src/config/config.service';
import {
  CONTEXT_LIBRARY_MCP_INSTRUCTIONS,
  ContextLibraryMcpToolsService,
} from '../service/context-library-mcp-tools.service';

const PROTOCOL_VERSION = '2025-06-18';

/** The session id a search made with the service key is logged under. */
export const MCP_SERVICE_SESSION = 'mcp:service';

/** What a personal key gets here: the reader keys were retired for the one Ally MCP. */
export const RETIRED_READER_KEY_MESSAGE =
  'Context Library keys were retired. Use the Ally MCP: make a key in Ally admin, your profile ' +
  'menu → Connect Claude Code, with the Context Library ticked.';

export { isServiceKey };

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
}

/**
 * The Context Library as an MCP server for Builder's runner (`scripts/builder/run-engine.sh`).
 * Streamable HTTP, JSON responses only: one POST, one JSON-RPC reply.
 *
 * Authenticated by the platform's service key (`x-api-key`, the one Builder's workflow already
 * holds), and it can only ever read what the `mcp_dev` use case is granted — clinical,
 * learner-facing and organisation material is locked out in code. Engineers' Claude Code reaches
 * the same tools through the one Ally MCP (`src/ally-mcp`, `amk_` keys); the personal reader keys
 * this endpoint used to take were retired, and a bearer key here is told where to get one.
 */
@ApiTags('Context Library — MCP')
@Controller('v1/context-library')
export class ContextLibraryMcpController {
  constructor(
    private readonly tools: ContextLibraryMcpToolsService,
    private readonly config: AppConfigService,
  ) {}

  @Post('mcp')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async mcp(
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-api-key') apiKey: string | undefined,
    @Body() body: JsonRpcRequest | JsonRpcRequest[],
    @Res() res: Response,
  ) {
    if (!isServiceKey(apiKey, this.config.apiKey)) {
      res.status(401).json({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32001,
          message:
            authorization?.trim() || apiKey === undefined
              ? RETIRED_READER_KEY_MESSAGE
              : 'Invalid API key',
        },
      });
      return;
    }
    const requests = Array.isArray(body) ? body : [body];
    const replies = [];
    for (const request of requests) {
      const reply = await this.handle(request, MCP_SERVICE_SESSION);
      if (reply) replies.push(reply);
    }
    if (!replies.length) {
      // Notifications only: accepted, nothing to say.
      res.status(202).end();
      return;
    }
    res.json(Array.isArray(body) ? replies : replies[0]);
  }

  private async handle(request: JsonRpcRequest, sessionId: string) {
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
          capabilities: { tools: {}, prompts: {} },
          serverInfo: { name: 'ally-context-library', version: '1.0.0' },
          instructions: CONTEXT_LIBRARY_MCP_INSTRUCTIONS,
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
            sessionId,
          ),
        );
      case 'prompts/list':
        return ok({ prompts: this.tools.prompts() });
      case 'prompts/get': {
        const prompt = await this.tools.getPrompt(
          String(request.params?.name ?? ''),
          request.params?.arguments ?? {},
          sessionId,
        );
        return typeof prompt === 'string' ? fail(-32602, prompt) : ok(prompt);
      }
      default:
        return fail(-32601, `Method not found: ${request?.method}`);
    }
  }
}
