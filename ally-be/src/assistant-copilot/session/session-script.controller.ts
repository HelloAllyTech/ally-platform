import {
  Body,
  ConflictException,
  Controller,
  NotFoundException,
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
import { IsOptional, IsString } from 'class-validator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import {
  ChatbotCan,
  ChatbotRole,
} from 'src/chatbot/access/chatbot-role.decorator';
import {
  ChatbotCapability,
  ChatbotMemberRole,
} from 'src/chatbot/enum/chatbot.enum';
import { sessionsEnabled } from 'src/chatbot/safety/switches';
import {
  sessionScriptProblems,
  storedSessionScript,
} from 'src/chatbot/sessions/session-script';
import { ChangeActor, ChangeOrigin } from '../enum/assistant-copilot.enum';
import { ChangeEventService } from '../service/change-event.service';
import { ConfigRegistryService } from '../service/config-registry.service';

const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

export class SessionCheckDto {
  @ApiProperty({
    description: 'A session script as the step editor has it, saved or not',
  })
  session!: unknown;
}

export class SessionSignOffDto {
  @ApiPropertyOptional({
    description:
      'The version the owner reviewed; refused when it changed since',
  })
  @IsOptional()
  @IsString()
  version?: string;
}

/**
 * SS1 S11, for the workspace's step editor: a script's problems while it is being written, and an
 * owner's sign-off. Both only while `ASSISTANT_SESSIONS_ENABLED` is on (404 otherwise).
 */
@ApiTags('Assistant copilot')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
export class SessionScriptController {
  constructor(
    private readonly registry: ConfigRegistryService,
    private readonly changes: ChangeEventService,
  ) {}

  @Post(':id/session/check')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Every problem with a session script, without saving it',
    description:
      'The same checks as saving it. `problems` is empty when it can be saved.',
  })
  check(@Body() dto: SessionCheckDto) {
    sessionsOn();
    return { problems: sessionScriptProblems(dto.session) };
  }

  @Post(':id/session/sign-off')
  @ChatbotRole(ChatbotMemberRole.OWNER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'An owner signs off the guided session as reviewed',
    description:
      'Stamps who and when on the saved script. Any later change to its steps clears it. Publishing without a sign-off warns but is allowed. 409 `no_session` / `stale_field`.',
  })
  async signOff(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SessionSignOffDto,
    @CurrentUser() user: TokenUser,
  ) {
    sessionsOn();
    const { value, version } = await this.registry.read(id, 'session');
    const script = storedSessionScript(value);
    if (!script) {
      throw new ConflictException({
        errorCode: 'no_session',
        message: 'Save a guided session before signing it off.',
      });
    }
    const name = (await this.changes.namesOf([user.id])).get(user.id);
    const result = await this.registry.write(id, 'session', script, {
      actor: ChangeActor.PERSON,
      origin: ChangeOrigin.FORM,
      userId: user.id,
      version: dto.version ?? version,
      confirmed: true,
      signOff: {
        by: name ?? user.username,
        at: new Date().toISOString(),
      },
      summary: 'Guided session reviewed and signed off',
    });
    return {
      eventId: result.event.id,
      version: result.version,
      after: result.after,
      staged: result.staged,
    };
  }
}

function sessionsOn(): void {
  if (!sessionsEnabled()) {
    throw new NotFoundException('Guided sessions are not available.');
  }
}
