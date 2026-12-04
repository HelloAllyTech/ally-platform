import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Response } from 'express';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import {
  AddChatbotAudienceDto,
  CreateChatbotDto,
  SetChatbotDocumentsDto,
  SetChatbotMembersDto,
  SetChatbotStatusDto,
  TestChatbotDto,
  UpdateChatbotDto,
  UpdateChatbotSettingsDto,
  UpdateChatbotDocumentDto,
} from '../dto/chatbot.dto';
import { ChatbotAudienceKind, ChatbotMemberRole } from '../enum/chatbot.enum';
import { CHATBOT_SECTIONS } from '../sections/chatbot-sections';
import { ChatbotAccessService } from '../service/chatbot-access.service';
import { ChatbotAudienceService } from '../service/chatbot-audience.service';
import { CostLockService, sameSetting } from '../service/cost-lock.service';
import {
  CHATBOT_ACTIVITY,
  type ChatbotActivityEvent,
} from '../type/chatbot-activity';
import { ExecutionManager } from '../../common/execution/execution-manager';
import {
  changesAdminOnlySetting,
  ChatbotSettingsService,
} from '../service/chatbot-settings.service';
import {
  CreateKbOwnedDocumentDto,
  CreateKbUploadUrlDto,
} from '../../knowledge-base/dto/knowledge-base.dto';
import { ChatbotService } from '../service/chatbot.service';
import { ChatbotRole, AssistantScope } from '../access/chatbot-role.decorator';
import { PlanService } from '../../billing/service/plan.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

/**
 * Chatbots. Every route is @CallerScopedRoute: what a caller sees is decided by their membership of
 * each bot (ChatbotAccessService), not by an organisation in the query, so an organisation-
 * restricted admin reaches exactly the bots they were added to.
 */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
@CallerScopedRoute()
export class ChatbotController {
  constructor(
    private readonly chatbots: ChatbotService,
    private readonly access: ChatbotAccessService,
    private readonly audience: ChatbotAudienceService,
    private readonly settings: ChatbotSettingsService,
    // TF1 round 2: a removal from the access list, for the assistant's History.
    @Optional() private readonly emitter?: EventEmitter2,
    // Assistant book P6: the Author's cost lock, enforced on the form's routes too.
    @Optional() private readonly costLock?: CostLockService,
    // Someone added to Who can use it takes a free seat at once (seats fill only at go-live).
    @Optional() private readonly plans?: PlanService,
  ) {}

  @Get('sections')
  @AssistantScope('list')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({ summary: 'The configurable sections of a chatbot' })
  sections() {
    return CHATBOT_SECTIONS;
  }

  @Get()
  @AssistantScope('list')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Chatbots you can see, with their connectors and last-30-day activity',
  })
  async list() {
    return {
      chatbots: await this.chatbots.list(),
      canCreate: await this.access.canCreate(),
    };
  }

  @Post()
  @AssistantScope('create')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Create a chatbot (anyone with the Chatbots feature; they become its owner). It starts as a draft.',
  })
  create(@Body() dto: CreateChatbotDto) {
    return this.chatbots.create(dto);
  }

  @Get('archived')
  @AssistantScope('list')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Removed chatbots you can see, most recent first; open one to read its conversations',
  })
  async listArchived() {
    return { chatbots: await this.chatbots.listArchived() };
  }

  @Get(':id')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.chatbots.get(id);
  }

  @Patch(':id')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Change name, persona, modes or model' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateChatbotDto,
  ) {
    if (dto.model !== undefined && this.costLock) {
      const { chatbot, roles } = await this.access.assert(
        id,
        ChatbotMemberRole.EDITOR,
      );
      if (!sameSetting(dto.model, chatbot.model)) {
        await this.costLock.assertMayChange(id, roles, ['model']);
      }
    }
    return this.chatbots.update(id, dto);
  }

  @Patch(':id/status')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Go live, pause, or back to draft' })
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetChatbotStatusDto,
  ) {
    return this.chatbots.setStatus(id, dto.status);
  }

  @Post(':id/archive')
  @HttpCode(204)
  @ChatbotRole(ChatbotMemberRole.OWNER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Archive a chatbot; its connectors are freed for another bot',
  })
  async archive(@Param('id', ParseUUIDPipe) id: string) {
    await this.chatbots.archive(id);
  }

  @Post(':id/restore')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Bring a removed chatbot back, paused; its channels are reconnected by hand',
  })
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.chatbots.restore(id);
  }

  // ── settings ──────────────────────────────────────────────────────────

  @Get(':id/settings')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({ summary: 'Defaults, this bot’s changes, and the result' })
  async getSettings(@Param('id', ParseUUIDPipe) id: string) {
    const { chatbot } = await this.access.assert(id);
    return this.settings.getChatbotView(chatbot);
  }

  @Put(':id/settings')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Replace this bot’s changes to the defaults',
    description:
      'Send every field the bot changes; one left out follows the default. Safety and rate limits can only be made stricter.',
  })
  async updateSettings(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateChatbotSettingsDto,
  ) {
    const { chatbot, roles } = await this.access.assert(
      id,
      ChatbotMemberRole.EDITOR,
    );
    const before = (chatbot.settings ?? {}) as Record<string, unknown>;
    const after = (dto.settings ?? {}) as Record<string, unknown>;
    if (this.costLock && !sameSetting(before.retrieval, after.retrieval)) {
      await this.costLock.assertMayChange(id, roles, ['retrieval']);
    }
    if (changesAdminOnlySetting(chatbot.settings, dto.settings)) {
      // Typing and abilities (hand_over) belong to the bot's owners (A1).
      await this.access.assert(id, ChatbotMemberRole.OWNER);
    }
    return this.settings.updateChatbotSettings(chatbot, dto.settings, {
      byOwner: true,
    });
  }

  // ── knowledge ─────────────────────────────────────────────────────────

  @Get(':id/documents')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  listDocuments(@Param('id', ParseUUIDPipe) id: string) {
    return this.chatbots.listDocuments(id);
  }

  @Put(':id/documents')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Replace the library documents this bot answers from',
  })
  setDocuments(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetChatbotDocumentsDto,
  ) {
    return this.chatbots.setDocuments(id, dto.documentIds);
  }

  @Post(':id/documents/upload-url')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: "Presigned S3 PUT for a document of the bot's own (pdf/docx/epub)",
  })
  createDocumentUploadUrl(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateKbUploadUrlDto,
  ) {
    return this.chatbots.createDocumentUploadUrl(id, dto);
  }

  @Post(':id/documents/private')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: "Add a document of the bot's own",
    description:
      'Only this bot sees and answers from it; it is not listed in the knowledge library. ' +
      "Queued for indexing; returns the bot's documents.",
  })
  addOwnDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateKbOwnedDocumentDto,
  ) {
    return this.chatbots.addOwnDocument(id, dto);
  }

  @Get(':id/documents/:documentId')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({ summary: "One of the bot's documents, with its text" })
  getDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.chatbots.getDocument(id, documentId);
  }

  @Patch(':id/documents/:documentId')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: "Rename one of the bot's own documents, or replace its text",
    description:
      'New text retrains the bot on the document. Library documents are edited in the library.',
  })
  updateOwnDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Body() dto: UpdateChatbotDocumentDto,
  ) {
    return this.chatbots.updateOwnDocument(id, documentId, dto);
  }

  @Delete(':id/documents/:documentId')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Take a document off the bot',
    description:
      "The bot's own document is archived as well; a library document stays in the library.",
  })
  removeDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.chatbots.removeDocument(id, documentId);
  }

  // ── team ──────────────────────────────────────────────────────────────

  @Get(':id/members')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  listMembers(@Param('id', ParseUUIDPipe) id: string) {
    return this.chatbots.listMembers(id);
  }

  @Put(':id/members')
  @ChatbotRole(ChatbotMemberRole.OWNER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Replace who can see and manage this bot (owners)' })
  setMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetChatbotMembersDto,
  ) {
    return this.chatbots.setMembers(id, dto);
  }

  // ── who can chat ──────────────────────────────────────────────────────

  @Get(':id/audience')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  async listAudience(@Param('id', ParseUUIDPipe) id: string) {
    await this.access.assert(id);
    return this.audience.list(id);
  }

  @Post(':id/audience')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Add people, organisations, phones or emails who may chat',
  })
  async addAudience(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddChatbotAudienceDto,
  ) {
    await this.access.assert(id, ChatbotMemberRole.EDITOR);
    const result = await this.audience.add(id, dto.entries);
    if (this.plans) {
      const actor = Number(ExecutionManager.getUserId() ?? 0) || null;
      for (const entry of dto.entries) {
        if (entry.kind !== ChatbotAudienceKind.EMAIL) continue;
        await this.plans
          .seatOrFreeSeat(id, entry.value, actor)
          .catch(() => undefined);
      }
    }
    return result;
  }

  @Delete(':id/audience/:entryId')
  @HttpCode(204)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  async removeAudience(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('entryId', ParseUUIDPipe) entryId: string,
  ) {
    await this.access.assert(id, ChatbotMemberRole.EDITOR);
    const entry = this.emitter
      ? (await this.audience.list(id)).find((e) => e.id === entryId)
      : undefined;
    await this.audience.remove(id, entryId);
    if (entry) {
      this.emitter?.emit(CHATBOT_ACTIVITY, {
        chatbotId: id,
        field: 'audience',
        before: entry.label || entry.value,
        after: null,
        userId: Number(ExecutionManager.getUserId() ?? 0) || null,
      } satisfies ChatbotActivityEvent);
    }
  }

  // ── test ──────────────────────────────────────────────────────────────

  @Post(':id/test')
  // FX2 R1: Try it spends the creator's free balance, so editors and owners only.
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary: 'Ask the bot a question without sending or storing anything',
    description:
      'Runs the same decision path as a real message. `draft` tries unsaved persona, model, document or settings changes.',
  })
  test(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TestChatbotDto) {
    return this.chatbots.test(id, dto);
  }

  @Post(':id/test/stream')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary: 'The same test as /test, streamed (SSE)',
    description:
      'Events: run_started, status, step, token (reply text, only once the check and the crisis check have cleared it), then final — exactly what /test returns — or error. A bot that does not stream (v1, a quick reply) sends final alone. Closing the connection stops the run.',
  })
  async testStream(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TestChatbotDto,
    @Res() res: Response,
  ): Promise<void> {
    const stop = new AbortController();
    let heartbeat: NodeJS.Timeout | undefined;
    res.on('close', () => {
      if (!res.writableEnded) stop.abort();
    });
    // Headers go out with the first event, so a refusal before the run (no access, bad draft) is
    // still a plain HTTP error the dashboard can fall back on.
    const send = (event: string, data: unknown): void => {
      if (stop.signal.aborted || res.writableEnded) return;
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        // Stop proxies (nginx, the ALB) buffering the stream into one late blob.
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders();
        heartbeat = setInterval(() => res.write(': ping\n\n'), 10_000);
      }
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    try {
      const result = await this.chatbots.test(id, dto, {
        onEvent: ({ event, data }) => send(event, data),
        signal: stop.signal,
      });
      send('final', result);
    } catch (error) {
      if (!res.headersSent) throw error;
      send('error', { code: 'internal' });
    } finally {
      clearInterval(heartbeat);
      if (res.headersSent && !res.writableEnded) res.end();
    }
  }
}
