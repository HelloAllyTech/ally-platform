import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { ChatbotRole } from '../../chatbot/access/chatbot-role.decorator';
import { GapsService } from './gaps.service';

const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

export class GapRefDto {
  @ApiProperty({
    description: '`q:<id>,…` (from chats) or `case:<id>` (predicted)',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  gapId!: string;
}

export class GapAnswerDto extends GapRefDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  text!: string;

  @ApiPropertyOptional({
    description: 'The question as the owner wants it saved',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  question?: string;
}

export class GapDismissDto extends GapRefDto {
  @ApiPropertyOptional({ description: 'Undo a dismiss' })
  @IsOptional()
  @IsBoolean()
  undo?: boolean;
}

/** OX1 §4: "Questions it can't answer yet" under Knowledge, and the navigator card. */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
@CallerScopedRoute()
export class GapsController {
  constructor(private readonly gaps: GapsService) {}

  @Get(':id/gaps')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary:
      'Questions it can’t answer yet: real ones from chats (grouped, personal details hidden) and predicted ones',
  })
  list(@Param('id', ParseUUIDPipe) id: string) {
    return this.gaps.list(id);
  }

  @Post(':id/gaps/answer')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Add the answer: an exact answer (working copy) and a saved test question',
  })
  answer(@Param('id', ParseUUIDPipe) id: string, @Body() dto: GapAnswerDto) {
    return this.gaps.answer(id, dto.gapId, dto.text, dto.question);
  }

  @Post(':id/gaps/decline')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'It shouldn’t answer this: a test question expecting a polite decline',
  })
  decline(@Param('id', ParseUUIDPipe) id: string, @Body() dto: GapRefDto) {
    return this.gaps.decline(id, dto.gapId);
  }

  @Post(':id/gaps/dismiss')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Dismiss a question from the list, or Undo' })
  dismiss(@Param('id', ParseUUIDPipe) id: string, @Body() dto: GapDismissDto) {
    return this.gaps.dismiss(id, dto.gapId, dto.undo === true);
  }
}
