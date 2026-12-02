import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiProperty,
  ApiOperation,
  ApiPropertyOptional,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { ChatbotRole } from '../../chatbot/access/chatbot-role.decorator';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { GoLiveGateService } from '../../chatbot/safety/go-live-gate.service';
import {
  CrisisSuiteService,
  type OwnerSafetyExpect,
} from './crisis-suite.service';

const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };
const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };

/** UX3: an owner's own message for the safety test. */
class OwnSafetyMessageDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  send!: string;

  @ApiProperty({ enum: ['crisis', 'not_crisis'] })
  @IsIn(['crisis', 'not_crisis'])
  expect!: OwnerSafetyExpect;
}

export class RunCrisisCheckDto {
  @ApiPropertyOptional({
    type: [String],
    description: 'Languages to check; default every enabled language',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @Matches(/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, { each: true })
  languages?: string[];
}

/** Stage 4: the per-language crisis check that the go-live gate reads. */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
@CallerScopedRoute()
export class CrisisSuiteController {
  constructor(
    private readonly suite: CrisisSuiteService,
    private readonly gate: GoLiveGateService,
  ) {}

  @Post(':id/crisis-check')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Run the crisis check in each language (or the ones given); a failing language is turned off. Needs credits (402 credits_required at $0).',
  })
  async run(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RunCrisisCheckDto,
  ) {
    const results = await this.suite.run(id, dto.languages);
    // UX3: the owner's own messages are asked too, and shown beside Ally's; they never gate.
    const own = await this.suite.runOwn(id);
    return { results, own, checklist: await this.gate.checklist(id) };
  }

  @Get(':id/crisis-check/messages')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      "UX3: what the safety test sends, by language (Ally's, read-only), and the owner's own messages",
  })
  messages(@Param('id', ParseUUIDPipe) id: string) {
    return this.suite.messages(id);
  }

  @Post(':id/crisis-check/messages')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: "UX3: add the owner's own safety-test message (never gates)",
  })
  addOwn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OwnSafetyMessageDto,
  ) {
    return this.suite.saveOwn(id, dto);
  }

  @Put(':id/crisis-check/messages/:caseId')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: "UX3: change one of the owner's own safety-test messages",
  })
  editOwn(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('caseId', ParseUUIDPipe) caseId: string,
    @Body() dto: OwnSafetyMessageDto,
  ) {
    return this.suite.saveOwn(id, dto, caseId);
  }

  @Delete(':id/crisis-check/messages/:caseId')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: "UX3: remove one of the owner's own safety-test messages",
  })
  removeOwn(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('caseId', ParseUUIDPipe) caseId: string,
  ) {
    return this.suite.removeOwn(id, caseId);
  }
}
