import { CopilotAcross } from 'src/copilot-core/across/copilot-across.service';
import {
  Body,
  Controller,
  Delete,
  Get,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  CopilotUploads,
  UPLOAD_MAX_BYTES,
} from 'src/copilot-core/analyze/uploads';
import { explainFor } from '../config/explain';
import { builderFeatures } from '../config/capability-guide';
import { MistakesService } from '../mistakes/mistakes.service';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { ChatbotCan } from 'src/chatbot/access/chatbot-role.decorator';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import {
  OPT_IN_SWITCHES,
  optInSwitchFromEnv,
} from 'src/chatbot/safety/switches';
import { RedisService } from 'src/redis/service/redis.service';
import { LoggerService } from 'src/logger/logger.service';
import { streamAgentTurnOverSse } from 'src/llm-agent/runtime/agent-sse.util';
import {
  ASSISTANT_COPILOT_ERROR_CODES,
  ASSISTANT_COPILOT_SSE_PING_INTERVAL_MS,
  ASSISTANT_COPILOT_TURN_LOCK_PREFIX,
  ASSISTANT_COPILOT_TURN_LOCK_TTL_SECONDS,
} from '../constants/assistant-copilot.constants';
import {
  AnswerConfirmationDto,
  DraftExactAnswerDto,
  ApplyWaitingDto,
  ChangeHistoryQueryDto,
  ConfigFieldWriteDto,
  CopilotMessageDto,
  CostLockDto,
  DecisionNoteDto,
  RestoreChangeDto,
  SupportGrantDto,
  UpdateDecisionNoteDto,
} from '../dto/assistant-copilot.dto';
import { AssistantCopilotOrchestratorService } from '../service/assistant-copilot-orchestrator.service';
import { AssistantCopilotThreadService } from '../service/assistant-copilot-thread.service';
import { AssistantCopilotAccessService } from '../service/assistant-copilot-access.service';
import { AssistantCopilotCatchUpService } from '../service/assistant-copilot-catch-up.service';
import { AssistantCopilotConfirmService } from '../service/assistant-copilot-confirm.service';
import {
  managerEnabled,
  setupReadEnabled,
} from 'src/copilot-core/copilot-core.constants';
import { SetupReaderService } from 'src/copilot-core/relay/setup-reader.service';
import {
  liveSharedDeps,
  type CopilotCoreDeps,
} from 'src/copilot-core/gateway/copilot-deps';
import { PermissionService } from 'src/chatbot/access/permission/permission.service';
import { ReadinessService } from 'src/bot-draft/home/readiness/readiness';
import { UsageQueryService } from 'src/billing/usage/usage-query';
import type { CopilotCoreCard } from 'src/copilot-core/gateway/copilot-gateway.service';
import {
  BuildLane,
  type BuildLaneDeps,
} from 'src/copilot-core/relay/build-lane';
import { TemplateService } from 'src/bot-draft/templates/template.service';
import { CheckupService } from 'src/bot-draft/checkup/checkup.service';
import { CopilotGoLiveService } from '../go-live/copilot-go-live.service';
import { CopilotRelayService } from 'src/copilot-core/relay/copilot-relay.service';
import {
  AssistantCopilotMessageRepository,
  AssistantCopilotSessionRepository,
} from '../repository/assistant-copilot.repository';
import { ExactAnswerDraftService } from '../service/exact-answer-draft.service';
import { ConfigRegistryService } from '../service/config-registry.service';
import { AssistantCopilotInterviewService } from '../service/assistant-copilot-interview.service';
import {
  ChangeEventService,
  oneRowPerSameChange,
} from '../service/change-event.service';
import { ChangeActor, ChangeOrigin } from '../enum/assistant-copilot.enum';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

const STREAM_FAILED =
  'That turn could not be started. Your messages are all still here; send it again.';

/** AF3-M: the action log screen's length, newest first. */
const ACTION_LOG_SCREEN_LIMIT = 50;

/**
 * The assistant copilot (book plan P4), on the existing Assistants toggle and role checks (D8):
 * the build capability (Owner, Editor) for everything about the copilot; view for the unified
 * change history, which Responders may read (X2). Dark behind ASSISTANT_COPILOT_ENABLED.
 */
@ApiTags('Assistant copilot')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
export class AssistantCopilotController {
  private readonly logger = LoggerService.getInstance(
    AssistantCopilotController.name,
  );

  constructor(
    private readonly orchestrator: AssistantCopilotOrchestratorService,
    private readonly thread: AssistantCopilotThreadService,
    private readonly access: AssistantCopilotAccessService,
    private readonly catchUp: AssistantCopilotCatchUpService,
    private readonly confirm: AssistantCopilotConfirmService,
    private readonly exactAnswerDraft: ExactAnswerDraftService,
    private readonly registry: ConfigRegistryService,
    private readonly changes: ChangeEventService,
    private readonly redis: RedisService,
    private readonly mistakes: MistakesService,
    // AF1: the new core, used while MANAGER_ENABLED is on (the default since AF2 Stop 4).
    private readonly relay: CopilotRelayService,
    private readonly sessionRows: AssistantCopilotSessionRepository,
    private readonly messageRows: AssistantCopilotMessageRepository,
    private readonly permission: PermissionService,
    private readonly readiness: ReadinessService,
    private readonly usage: UsageQueryService,
    @Optional() private readonly interviews?: AssistantCopilotInterviewService,
    @Optional() private readonly uploads?: CopilotUploads,
    @Optional() private readonly across?: CopilotAcross,
    @Optional() private readonly templates?: TemplateService,
    @Optional() private readonly checkups?: CheckupService,
    @Optional() private readonly setupReader?: SetupReaderService,
    @Optional() private readonly goLiveActions?: CopilotGoLiveService,
  ) {}

  /** Build lane: a setup step's plain answer is saved at once, without the core's planner. */
  private async buildLane(
    id: string,
    dto: Record<string, any>,
    userId: number,
  ) {
    if (!this.interviews) return null;
    const lane = new BuildLane({
      sessions: this.sessionRows as unknown as CopilotCoreDeps['sessions'],
      messages: this.messageRows as unknown as CopilotCoreDeps['messages'],
      registry: this.registry as unknown as CopilotCoreDeps['registry'],
      interview: this.interviews as unknown as BuildLaneDeps['interview'],
      templates: this.templates ?? null,
      checkup: this.checkups
        ? (this.checkups as unknown as BuildLaneDeps['checkup'])
        : null,
      reader: this.setupReader ?? null,
      readEnabled: setupReadEnabled,
      readiness: this.readiness,
      goLiveActions: this.goLiveActions ?? null,
    });
    try {
      return await lane.take(id, userId, {
        message: String(dto.message ?? ''),
        questionId: dto.questionId,
        interview: dto.interview,
      });
    } catch (error) {
      this.logger.warn(
        `[COPILOT_CORE] build lane passed the turn on: ${String(error).slice(0, 200)}`,
      );
      return null;
    }
  }

  /** AF1: the live services the core's relay reads and writes through. */
  private coreDeps(): CopilotCoreDeps {
    return {
      access: this.access as unknown as CopilotCoreDeps['access'],
      sessions: this.sessionRows as unknown as CopilotCoreDeps['sessions'],
      messages: this.messageRows as unknown as CopilotCoreDeps['messages'],
      registry: this.registry as unknown as CopilotCoreDeps['registry'],
      changes: {
        history: (chatbotId, filter, viewerId) =>
          this.changes.history(chatbotId, filter ?? {}, viewerId),
        undo: (chatbotId, eventId, userId) =>
          this.registry.undo(chatbotId, eventId, userId),
      },
      interview: this.interviews
        ? (this.interviews as unknown as CopilotCoreDeps['interview'])
        : null,
      templates: this.templates ?? null,
      ...liveSharedDeps({
        permission: this.permission,
        readiness: this.readiness,
        usage: this.usage,
      }),
    };
  }

  @Get(':id/copilot')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      "The assistant's copilot thread, whether the copilot is on (and PL1's parts layout), and this person's last visit",
  })
  async open(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    const [thread, enabled] = await Promise.all([
      this.thread.open(id, user.id),
      this.orchestrator.enabled(),
    ]);
    // PL1: whether the page shows the part list, on the response the page already reads.
    return {
      ...thread,
      enabled,
      partsLayout: optInSwitchFromEnv(OPT_IN_SWITCHES.pl1PartsLayout),
    };
  }

  @Post(':id/copilot/messages/stream')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Stream one copilot turn (SSE: token / tool_call / tool_result / question / confirm / change / try_it / open_step / decision_note / catch_up / receipt / error / done)',
  })
  async stream(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CopilotMessageDto,
    @CurrentUser() user: TokenUser,
    @Res() res: Response,
  ) {
    // One turn at a time per assistant: teammates' messages queue behind each other (C1).
    const lockKey = `${ASSISTANT_COPILOT_TURN_LOCK_PREFIX}:${id}`;
    await streamAgentTurnOverSse({
      res,
      // AF1: MANAGER_ENABLED (on by default since AF2 Stop 4) runs the turn on the new core; set false, the old orchestrator.
      frames: async function* (this: AssistantCopilotController) {
        if (!managerEnabled()) {
          yield* this.orchestrator.streamTurn(id, dto, user.id);
          return;
        }
        const lane = await this.buildLane(id, dto as never, user.id);
        if (lane) {
          yield* lane();
          return;
        }
        // The setup screen's own step (skip, change an earlier answer, resume), applied first.
        if (dto.interview && this.interviews) {
          await this.interviews
            .applyTurnInput(id, user.id, dto.interview as never)
            .catch(() => undefined);
        }
        yield* this.relay.streamTurn(
          this.coreDeps(),
          id,
          dto.message ?? '',
          user.id,
        );
      }.bind(this),
      lock: {
        acquire: () =>
          this.redis.acquireLock(
            lockKey,
            ASSISTANT_COPILOT_TURN_LOCK_TTL_SECONDS,
          ),
        release: () => this.redis.releaseLock(lockKey),
      },
      heartbeatMs: ASSISTANT_COPILOT_SSE_PING_INTERVAL_MS,
      busy: {
        code: ASSISTANT_COPILOT_ERROR_CODES.TURN_IN_PROGRESS,
        message:
          'The copilot is answering a teammate right now. Send yours again in a moment.',
      },
      failure: {
        notFoundCode: ASSISTANT_COPILOT_ERROR_CODES.SESSION_NOT_FOUND,
        code: ASSISTANT_COPILOT_ERROR_CODES.STREAM_FAILED,
        message: STREAM_FAILED,
      },
      log: this.logger,
      label: `Assistant copilot ${id}`,
    });
  }

  @Delete(':id/copilot/messages/:messageId')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'An Author deletes one copilot message' })
  deleteMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.thread.deleteMessage(id, messageId, user.id);
  }

  /**
   * AF3-X step 5: a spreadsheet for the Copilot (CSV or TSV). It is read and kept for two hours
   * for this person and bot; the Copilot sees its columns and masked rows only, and anything it
   * adds to the bot comes as a card to approve.
   */
  @Post(':id/copilot/uploads')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Give the Copilot a spreadsheet (CSV or TSV)' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: UPLOAD_MAX_BYTES + 1, files: 1 },
    }),
  )
  async upload(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: TokenUser,
  ) {
    if (!this.uploads) return { ok: false, refused: 'Uploads are off.' };
    if (!file) return { ok: false, refused: 'Attach the sheet as "file".' };
    const got = await this.uploads.add(
      id,
      user.id,
      file.originalname,
      file.buffer,
    );
    return 'refused' in got ? { ok: false, ...got } : { ok: true, ...got };
  }

  @Post(':id/copilot/confirmations/:confirmationId')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Confirm or decline a change the copilot asked about',
  })
  async answerConfirmation(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('confirmationId', ParseUUIDPipe) confirmationId: string,
    @Body() dto: AnswerConfirmationDto,
    @CurrentUser() user: TokenUser,
  ) {
    // AF1: a card the new core proposed is answered by resuming its graph (`act` writes it).
    if (managerEnabled()) {
      const session = await this.sessionRows.ensure(id, user.id);
      const card = (session.metadata?.confirmations ?? {})[confirmationId] as
        | CopilotCoreCard
        | undefined;
      if (card?.graph) {
        return this.relay.answer(
          this.coreDeps(),
          id,
          confirmationId,
          Boolean(dto.accept),
          user.id,
        );
      }
    }
    if (!dto.accept) {
      return this.confirm.answer(id, confirmationId, false, user.id);
    }
    // Good Bots phase 3: a Heads-up card for each mistake the approved change brought in.
    const { result, headsUps } = await this.mistakes.aroundChange(id, () =>
      this.confirm.answer(id, confirmationId, true, user.id),
    );
    return headsUps.length ? { ...result, headsUps } : result;
  }

  @Get(
    ':id/copilot/messages/:messageId/confirmations/:confirmationId/before-after',
  )
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'OX1: the before/after of an approved change (running, done or failed), from your own thread',
  })
  beforeAfter(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Param('confirmationId', ParseUUIDPipe) confirmationId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.confirm.beforeAfterOf(id, messageId, confirmationId, user.id);
  }

  @Post(':id/copilot/exact-answers/draft')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'OX1 P4: suggest other ways to ask an exact answer, and its Hindi and Hinglish answers. Saves nothing; a draft that changes a number, day or name is dropped.',
  })
  draftExactAnswer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DraftExactAnswerDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.exactAnswerDraft.draft(id, user.id, dto);
  }

  @Get(':id/copilot/catch-up')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      '"Catch me up": stored, rebuilt only when notes, history or the to-do list changed',
  })
  catchUpCard(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.catchUp.forMember(id, user.id);
  }

  @Get(':id/copilot/explain')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'A card\'s Why? link: the reviewed "How bots work" explainer for a setting, lever or topic (from code, no model). `explain: null` when there is none.',
  })
  explain(
    @Param('id', ParseUUIDPipe) _id: string,
    @Query('field') field?: string,
    @Query('lever') lever?: string,
    @Query('topic') topic?: string,
  ) {
    const clip = (v?: string) =>
      typeof v === 'string' && v.length <= 80 ? v : undefined;
    return {
      explain: explainFor(
        { field: clip(field), lever: clip(lever), topic: clip(topic) },
        builderFeatures(),
      ),
    };
  }

  @Get(':id/copilot/since-last-visit')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: '"Since you last looked", from this person’s own last visit',
  })
  sinceLastVisit(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.catchUp.sinceLastVisit(id, user.id);
  }

  @Get(':id/copilot/config')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Every setting the copilot reads, with versions and rules',
  })
  config(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.registry.snapshot(id, user.id);
  }

  @Patch(':id/copilot/config/:field')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'The workspace form saves one setting (book plan P6), through the same registry as the copilot',
    description:
      'Role checks, the cost lock, the owner-only rule on loosening safety, versions, confirm-first fields and staging all apply. On a live assistant an answer setting waits for Apply (`staged: true`). 409 `stale_field` / `confirm_required`, 403 `cost_locked` / `author_only` / `owner_only_loosen` / `read_only_field`.',
  })
  writeField(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('field') field: string,
    @Body() dto: ConfigFieldWriteDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.registry
      .write(id, field, dto.value, {
        actor: ChangeActor.PERSON,
        origin: ChangeOrigin.FORM,
        userId: user.id,
        version: dto.version ?? null,
        // The form's own confirm step: the person clicked it in this browser.
        confirmedBy: dto.confirmed ? 'form' : null,
      })
      .then(async (change) => {
        // SV3-12 (E-17): a setting saved on the form answers its interview topic, as the
        // copilot's own change does; the languages step came back after the form set it.
        await this.interviews
          ?.noteFieldChanged(id, user.id, field)
          .catch(() => undefined);
        return changeView(change);
      });
  }

  @Put(':id/copilot/cost-lock')
  @ChatbotCan(ChatbotCapability.MANAGE_PEOPLE)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'An Author locks or unlocks the cost-affecting settings',
  })
  costLock(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CostLockDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.registry.setCostLock(id, dto.locked, user.id);
  }

  // ── decision notes ──

  @Get(':id/copilot/notes')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  listNotes(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.thread.listNotes(id, user.id);
  }

  @Post(':id/copilot/notes')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  addNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecisionNoteDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.thread.addNote(id, user.id, dto);
  }

  @Patch(':id/copilot/notes/:noteId')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  updateNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @Body() dto: UpdateDecisionNoteDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.thread.updateNote(id, noteId, user.id, dto);
  }

  @Delete(':id/copilot/notes/:noteId')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  deleteNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.thread.deleteNote(id, noteId, user.id);
  }

  // ── support access (Authors) ──

  @Get(':id/copilot/support-access')
  @ChatbotCan(ChatbotCapability.MANAGE_PEOPLE)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  listGrants(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.access.listGrants(id, user.id);
  }

  @Post(':id/copilot/support-access')
  @ChatbotCan(ChatbotCapability.MANAGE_PEOPLE)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Give one Ally staff member time-limited read access to the copilot',
  })
  grant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SupportGrantDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.access.grant(id, user.id, dto);
  }

  @Delete(':id/copilot/support-access/:grantId')
  @ChatbotCan(ChatbotCapability.MANAGE_PEOPLE)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('grantId', ParseUUIDPipe) grantId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.access.revoke(id, grantId, user.id);
  }

  // ── AF3-M: the action log across this organisation's bots ──

  @Get(':id/copilot/action-log')
  @ChatbotCan(ChatbotCapability.VIEW)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      "What the copilot changed and worked out across this organisation's bots the reader works on, newest first, an Open link to each bot's History",
  })
  async actionLog(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    if (!this.across || !user?.id) return { entries: [] };
    // The same scope as the Copilot's: one organisation, the bots this person may read. Ally
    // staff on a logged view of this bot are no member of it, so the scope is empty.
    const scope = await this.across.scope(user.id, id);
    const entries = await this.across.actionLog(
      user.id,
      scope.bots,
      ACTION_LOG_SCREEN_LIMIT,
    );
    return { entries };
  }

  // ── the unified change history (C7, G4) ──

  @Get(':id/change-history')
  @ChatbotCan(ChatbotCapability.VIEW)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Every change to this assistant, settings and knowledge, newest first, with its one button',
  })
  history(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ChangeHistoryQueryDto,
    @CurrentUser() user: TokenUser,
  ) {
    // The reader's own changes say "You".
    return this.changes.history(id, query, user?.id);
  }

  @Get(':id/change-history/waiting')
  @ChatbotCan(ChatbotCapability.VIEW)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Changes waiting to go live: settings, and passages the copilot added to a live good bot (area `knowledge`)',
  })
  async waiting(@Param('id', ParseUUIDPipe) id: string) {
    const rows = oneRowPerSameChange(await this.changes.waiting(id));
    const names = await this.changes.namesOf(rows.map((r) => r.userId));
    const moved = await this.registry
      .heldChangedSince(id)
      .catch(() => new Map<string, unknown>());
    return rows.map((r) => ({
      // P8: the live value moved after this was held (the legacy form saved it): a conflict.
      ...(moved.has(r.id) ? { changedSince: { now: moved.get(r.id) } } : {}),
      id: r.id,
      at: r.at,
      area: r.area,
      field: r.field,
      label: r.label,
      before: r.before,
      after: r.after,
      summary: r.summary,
      who: r.userId ? (names.get(r.userId) ?? null) : null,
      // FX21 TA-4: a setting held outside the working copy (who can chat, fixed messages …). The
      // working copy's own pending list never has it, so the home's "Publish changes" adds these.
      held: r.detail?.held === 'outside_working_copy',
    }));
  }

  @Post(':id/change-history/waiting/apply')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      '"Apply all" (or `ids`): the changes waiting to go live reach customers',
    description:
      "The working copy's fields go through its own Apply (safety check, credits rule); held settings through their own services. Each change is checked for the person pressing Apply: one that loosens safety stays waiting for an owner (`notApplied` with `owner_only_loosen`). Returns `{applied, notApplied, warnings}`.",
  })
  async applyWaiting(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApplyWaitingDto,
    @CurrentUser() user: TokenUser,
  ) {
    // Good Bots phase 3: an Apply can't bring in a mistake that blocks going live.
    await this.mistakes.assertApplyAddsNone(
      id,
      await this.mistakes.fieldsOfWaiting(id, dto?.ids),
    );
    return this.registry.applyWaiting(id, user.id, dto?.ids);
  }

  @Post(':id/change-history/:eventId/discard')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Discard a change waiting to go live' })
  discardWaiting(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.registry.discard(id, eventId, user.id).then(changeView);
  }

  @Post(':id/change-history/operations/:operationId/undo')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Undo one knowledge operation (all its passages) by its operation id: the copilot change card',
  })
  undoOperation(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('operationId', ParseUUIDPipe) operationId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.registry.undoKnowledgeOperation(id, operationId, user.id);
  }

  @Post(':id/change-history/:eventId/undo')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Undo the newest change to a field',
    description:
      'The click confirms a confirm-first field. 403 `owner_only_loosen` when the undo would loosen a safety setting and the caller is not an owner.',
  })
  undo(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.registry.undo(id, eventId, user.id).then(changeView);
  }

  @Post(':id/change-history/:eventId/restore')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Restore the value an older change set, as a new change',
    description:
      'The click confirms a confirm-first field. 403 `owner_only_loosen` when the restore would loosen a safety setting and the caller is not an owner.',
  })
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: RestoreChangeDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.registry
      .restore(id, eventId, user.id, dto.to ?? 'after')
      .then(changeView);
  }
}

function changeView(
  result: Awaited<ReturnType<ConfigRegistryService['write']>>,
) {
  return {
    eventId: result.event.id,
    field: result.field,
    label: result.label,
    before: result.before,
    after: result.after,
    version: result.version,
    staged: result.staged,
    costNote: result.costNote,
    tryIt: result.tryIt,
    summary: result.event.summary,
  };
}
