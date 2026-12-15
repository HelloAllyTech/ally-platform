import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExcludeEndpoint,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { isServiceKey } from 'src/common/util/service-key';
import { AppConfigService } from 'src/config/config.service';
import {
  CONTEXT_LIBRARY_MCP_INSTRUCTIONS,
  ContextLibraryMcpToolsService,
} from '../service/context-library-mcp-tools.service';
import { ContextReaderKeyService } from '../service/context-reader-key.service';

const PROTOCOL_VERSION = '2025-06-18';

/** The session id a search made with the service key is logged under. */
export const MCP_SERVICE_SESSION = 'mcp:service';

export { isServiceKey };

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
}

/**
 * The Context Library as an MCP server for engineers' Claude Code (it replaced the third-party
 * guidance bridge script on 2026-11-09). Streamable HTTP, JSON responses only: one POST, one JSON-RPC reply.
 *
 * Authenticated by a read-only personal key (`Authorization: Bearer clr_…`), not an admin
 * session, and it can only ever read what the `mcp_dev` use case is granted — clinical,
 * learner-facing and organisation material is locked out in code.
 *
 * The platform's service key (`x-api-key`, the one Builder's workflow already holds) is accepted
 * in place of a reader key, with exactly the same `mcp_dev` grants, so Builder's runner needs no
 * setting of its own. A request that carries a bearer key is judged on that key alone.
 */
@ApiTags('Context Library — MCP')
@Controller('v1/context-library')
export class ContextLibraryMcpController {
  constructor(
    private readonly keys: ContextReaderKeyService,
    private readonly tools: ContextLibraryMcpToolsService,
    private readonly config: AppConfigService,
  ) {}

  // ── Keys (admin session) ───────────────────────────────────────────────────

  @Get('reader-keys')
  @ApiBearerAuth()
  @RequireFeatureToggle(FeatureToggleKey.CONTEXT_LIBRARY, {
    permissions: [PERMISSIONS.VIEW_CONTEXT_LIBRARY],
  })
  @ApiOperation({ summary: 'Your read-only keys for Claude Code' })
  listKeys(@CurrentUser() user: TokenUser) {
    return this.keys.list(user.id);
  }

  @Post('reader-keys')
  @ApiBearerAuth()
  @RequireFeatureToggle(FeatureToggleKey.CONTEXT_LIBRARY, {
    permissions: [PERMISSIONS.VIEW_CONTEXT_LIBRARY],
  })
  @ApiOperation({
    summary: 'Create a read-only key. The key is in this response only.',
  })
  createKey(@CurrentUser() user: TokenUser, @Body() body: { label?: string }) {
    return this.keys.create(user.id, String(body?.label ?? ''));
  }

  @Delete('reader-keys/:id')
  @ApiBearerAuth()
  @RequireFeatureToggle(FeatureToggleKey.CONTEXT_LIBRARY, {
    permissions: [PERMISSIONS.VIEW_CONTEXT_LIBRARY],
  })
  revokeKey(
    @CurrentUser() user: TokenUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.keys.revoke(user.id, id);
  }

  @Post('reader-keys/:id/restore')
  @ApiBearerAuth()
  @RequireFeatureToggle(FeatureToggleKey.CONTEXT_LIBRARY, {
    permissions: [PERMISSIONS.VIEW_CONTEXT_LIBRARY],
  })
  restoreKey(
    @CurrentUser() user: TokenUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.keys.restore(user.id, id);
  }

  // ── MCP (reader key) ───────────────────────────────────────────────────────

  @Post('mcp')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async mcp(
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-api-key') apiKey: string | undefined,
    @Body() body: JsonRpcRequest | JsonRpcRequest[],
    @Res() res: Response,
  ) {
    let sessionId: string;
    try {
      if (!authorization?.trim() && apiKey !== undefined) {
        if (!isServiceKey(apiKey, this.config.apiKey)) {
          throw new UnauthorizedException('Invalid API key');
        }
        sessionId = MCP_SERVICE_SESSION;
      } else {
        const key = await this.keys.verify(authorization);
        sessionId = `mcp:${key.id}`;
      }
    } catch (error) {
      res.status(401).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: (error as Error).message },
      });
      return;
    }
    const requests = Array.isArray(body) ? body : [body];
    const replies = [];
    for (const request of requests) {
      const reply = await this.handle(request, sessionId);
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
