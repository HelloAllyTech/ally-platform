import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { ChatbotRole } from '../access/chatbot-role.decorator';
import { ChatbotMemberRole } from '../enum/chatbot.enum';
import { CareTeamService } from './care-team.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

export class CareTeamApprovalDto {
  @ApiProperty({ description: 'The clinical lead’s name, as they tick it' })
  @IsString()
  @MaxLength(120)
  name!: string;
}

export class CareTeamProcedureDto {
  @ApiProperty({
    description:
      'The supervisor and crisis procedure: who staff call, in what order',
  })
  @IsString()
  @MaxLength(500)
  procedure!: string;
}

/** MD1: a care-team assistant's clinical approval of its documents, and its crisis procedure. */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1')
@CallerScopedRoute()
export class CareTeamController {
  constructor(private readonly careTeam: CareTeamService) {}

  @Get('chatbots/:id/care-team')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'A care-team assistant: its clinical lead, crisis procedure, and which documents are approved',
  })
  view(@Param('id', ParseUUIDPipe) id: string) {
    return this.careTeam.view(id);
  }

  @Post('chatbots/:id/care-team/approval')
  @ChatbotRole(ChatbotMemberRole.OWNER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'The clinical lead approves every document the assistant has now (owners only)',
  })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CareTeamApprovalDto,
  ) {
    return this.careTeam.approve(id, dto.name);
  }

  @Put('chatbots/:id/care-team/procedure')
  @ChatbotRole(ChatbotMemberRole.OWNER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Change the supervisor and crisis procedure (owners only)',
  })
  setProcedure(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CareTeamProcedureDto,
  ) {
    return this.careTeam.setProcedure(id, dto.procedure);
  }
}
