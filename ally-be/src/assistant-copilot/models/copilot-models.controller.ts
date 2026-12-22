import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { ChatbotCan } from 'src/chatbot/access/chatbot-role.decorator';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import { ConfigRegistryService } from '../service/config-registry.service';
import { ChangeActor, ChangeOrigin } from '../enum/assistant-copilot.enum';
import { CopilotModelsService } from './copilot-models.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

export class RollBackAiDto {
  /** A part ref (`knowledge`, `tables:<key>`, …); left out for the whole bot. */
  @IsOptional()
  @IsString()
  @MaxLength(90)
  part?: string;
}

/**
 * MESH4: the Copilot's model and cost cards, and the one section → part map. Behind
 * `MESH_COPILOT_MODELS_ENABLED`: off, `parts` answers `{ enabled: false }` (the server decides,
 * MESH3-FX D) and the rest 404.
 */
@ApiTags('Assistant copilot')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
export class CopilotModelsController {
  constructor(
    private readonly models: CopilotModelsService,
    private readonly registry: ConfigRegistryService,
  ) {}

  @Get(':id/copilot-models/parts')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'MESH4: whether the model and cost tools are on, and every part of the bot with the screen that opens it (the one map the Copilot and the parts layout share)',
  })
  async parts(@Param('id', ParseUUIDPipe) id: string) {
    // PL1: the parts layout lists the parts whatever the switches say; `enabled` is about the
    // model and cost tools only.
    return {
      enabled: this.models.enabled(),
      parts: await this.models.parts(id),
    };
  }

  @Get(':id/copilot-models/cards/:messageId/:cardId')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'MESH4: a model or cost card from your own thread (a test or compare is polled here while it runs)',
  })
  card(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @CurrentUser() user: TokenUser,
  ) {
    this.assertOn();
    return this.models.cardOf(id, messageId, cardId, user.id);
  }

  @Post(':id/copilot-models/cards/:messageId/:cardId/run')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'MESH4: "Run it" on a test or compare that showed its cost first (the creator only; never one over the refuse amount)',
  })
  run(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @CurrentUser() user: TokenUser,
  ) {
    this.assertOn();
    return this.models.confirmRun(id, messageId, cardId, user.id);
  }

  @Post(':id/copilot-models/roll-back')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'MESH4: "Undo to last published" in a part\'s AI and cost block: the published models and limits back in the working copy, through the registry (History, Undo, the creator check). `{ nothing: true }` when nothing waits',
  })
  async rollBack(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RollBackAiDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.assertOn();
    if (!(await this.models.isCreator(id, user.id))) {
      throw new ForbiddenException({ errorCode: 'only_creator' });
    }
    const scoped = dto.part
      ? await this.models.scope(id, dto.part, null)
      : { part: null };
    if ('refused' in scoped && scoped.refused) {
      throw new ForbiddenException({ errorCode: scoped.refused });
    }
    const value = await this.models.rollbackValue(id, scoped.part);
    if (!value) return { nothing: true };
    const result = await this.registry.write(id, 'recipe', value, {
      actor: ChangeActor.PERSON,
      origin: ChangeOrigin.FORM,
      userId: user.id,
      version: null,
      // The block's own button: the person clicked it.
      confirmedBy: 'form',
    });
    return { nothing: false, staged: result.staged };
  }

  private assertOn(): void {
    if (!this.models.enabled()) {
      throw new ForbiddenException({ errorCode: 'mesh4_off' });
    }
  }
}
