import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { AuthPermissions } from 'src/auth/decorators/auth-permissions.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { StartLabRoleplaySessionDto } from '../dto/roleplay-lab-release.dto';
import {
  LabCounselorResult,
  LabCounselorSession,
  LabRoleplayBrief,
  RoleplayLabCounselorService,
} from '../service/roleplay-lab-counselor.service';

/**
 * Counselors' side of released Lab roleplays (Learn → Simulations): the join
 * brief, starting a call, and the results. Same permissions as a Simulation;
 * everything is scoped to the caller's organization and own sessions.
 */
@ApiTags('Learn — Lab roleplays')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'learn/lab-roleplays', version: '1' })
export class LabRoleplayLearnController {
  constructor(private readonly counselor: RoleplayLabCounselorService) {}

  @AuthPermissions([PERMISSIONS.VIEW_SCENARIOS])
  @Get('sessions/:sessionId')
  @ApiOperation({
    summary: 'My Lab roleplay call: score, levels, evidence, safety line',
  })
  result(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser() user: TokenUser,
  ): Promise<LabCounselorResult> {
    return this.counselor.result(user.id, sessionId);
  }

  @AuthPermissions([PERMISSIONS.VIEW_SCENARIOS])
  @Get(':scenarioId')
  @ApiOperation({
    summary: 'The join screen: what the call is about and its focus skills',
  })
  brief(
    @Param('scenarioId', ParseIntPipe) scenarioId: number,
    @CurrentUser() user: TokenUser,
  ): Promise<LabRoleplayBrief> {
    return this.counselor.brief(user.id, scenarioId);
  }

  @AuthPermissions([PERMISSIONS.EDIT_SCENARIO_SESSION])
  @Post(':scenarioId/sessions')
  @ApiOperation({ summary: 'Start a call with a Lab roleplay' })
  start(
    @Param('scenarioId', ParseIntPipe) scenarioId: number,
    @Body() dto: StartLabRoleplaySessionDto,
    @CurrentUser() user: TokenUser,
  ): Promise<LabCounselorSession> {
    return this.counselor.start(user.id, scenarioId, dto);
  }
}
