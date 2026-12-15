import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiExcludeEndpoint,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from 'src/auth/decorators/auth.metadata';
import { RequirePermissions } from 'src/auth/decorators/permissions.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { PermissionsGuard } from 'src/auth/guards/permissions.guard';
import { TokenUser } from 'src/auth/type/auth.types';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import {
  ALLY_MCP_TOOLSET_GATES,
  AllyMcpToolset,
} from '../constants/ally-mcp.constants';
import { CreateAllyMcpKeyDto } from '../dto/create-ally-mcp-key.dto';
import { AllyMcpAccessService } from '../service/ally-mcp-access.service';
import {
  AllyMcpKeyRow,
  AllyMcpKeyService,
  knownToolsets,
} from '../service/ally-mcp-key.service';
import {
  AllyMcpServerService,
  JsonRpcRequest,
} from '../service/ally-mcp-server.service';

const rpcError = (res: Response, status: number, message: string) =>
  res.status(status).json({
    jsonrpc: '2.0',
    id: null,
    error: { code: -32001, message },
  });

/**
 * The one Ally MCP for coding agents (Claude Code): Context Library, Product Manual, Roleplay Lab,
 * Blog and Ally admin tools behind one server and one `amk_` key, made in Ally admin → profile menu →
 * Connect Claude Code. The key routes need a signed-in admin; the MCP route checks its own key,
 * then which of the key's tool sets its owner may still use.
 */
@ApiTags('Ally MCP')
@Controller({ path: 'ally-mcp', version: '1' })
export class AllyMcpController {
  constructor(
    private readonly keys: AllyMcpKeyService,
    private readonly access: AllyMcpAccessService,
    private readonly server: AllyMcpServerService,
  ) {}

  // ── Keys (admin session) ───────────────────────────────────────────────────

  @Get('toolsets')
  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'), PermissionsGuard)
  @RequirePermissions([PERMISSIONS.SYSTEM_ACCESS])
  @ApiOperation({
    summary: 'The tool sets a key can carry, and which of them you can use',
  })
  async toolsets(@CurrentUser() user: TokenUser): Promise<{
    toolsets: { id: AllyMcpToolset; name: string; available: boolean }[];
  }> {
    const available = await this.access.availableToolsets(user.id);
    return {
      toolsets: ALLY_MCP_TOOLSET_GATES.map((gate) => ({
        id: gate.id,
        name: gate.name,
        available: available.has(gate.id),
      })),
    };
  }

  @Get('keys')
  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'), PermissionsGuard)
  @RequirePermissions([PERMISSIONS.SYSTEM_ACCESS])
  @ApiOperation({ summary: 'Your Ally MCP keys' })
  async listKeys(
    @CurrentUser() user: TokenUser,
  ): Promise<{ keys: AllyMcpKeyRow[] }> {
    return { keys: await this.keys.list(user.id) };
  }

  @Post('keys')
  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'), PermissionsGuard)
  @RequirePermissions([PERMISSIONS.SYSTEM_ACCESS])
  @ApiOperation({
    summary: 'Create a key. The key (amk_…) is in this response only.',
  })
  createKey(
    @CurrentUser() user: TokenUser,
    @Body() dto: CreateAllyMcpKeyDto,
  ): Promise<AllyMcpKeyRow & { key: string }> {
    return this.keys.create(user.id, dto);
  }

  @Delete('keys/:id')
  @ApiBearerAuth()
  @UseGuards(AuthGuard('jwt'), PermissionsGuard)
  @RequirePermissions([PERMISSIONS.SYSTEM_ACCESS])
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke one of your keys' })
  async revokeKey(
    @CurrentUser() user: TokenUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.keys.revoke(user.id, id);
  }

  // ── MCP (Ally MCP key) ─────────────────────────────────────────────────────

  @Public()
  @Post('mcp')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async mcp(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: JsonRpcRequest | JsonRpcRequest[],
    @Res() res: Response,
  ): Promise<void> {
    let caller;
    try {
      const key = await this.keys.verify(authorization);
      const keyToolsets = new Set(knownToolsets(key.toolsets ?? []));
      const available = await this.access.availableToolsets(key.ownerId);
      const toolsets = new Set(
        [...keyToolsets].filter((t) => available.has(t)),
      );
      if (!toolsets.size) {
        rpcError(
          res,
          401,
          'The person who made this key no longer has access to any of its tools.',
        );
        return;
      }
      caller = {
        keyId: key.id,
        ownerId: key.ownerId,
        labWrite: key.labWrite,
        adminWrite: key.adminWrite ?? false,
        keyCreatedAt: key.createdAt,
        toolsets,
        keyToolsets,
      };
    } catch (error) {
      const status = error instanceof HttpException ? error.getStatus() : 401;
      rpcError(res, status === 429 ? 429 : 401, (error as Error).message);
      return;
    }
    const requests = Array.isArray(body) ? body : [body];
    const replies: unknown[] = [];
    for (const request of requests) {
      const reply = await this.server.handle(request, caller);
      if (reply) replies.push(reply);
    }
    if (!replies.length) {
      // Notifications only: accepted, nothing to say.
      res.status(202).end();
      return;
    }
    res.json(Array.isArray(body) ? replies : replies[0]);
  }
}
