import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProduces,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ROLEPLAY_LAB_PORTRAIT_CACHE_CONTROL } from 'src/roleplay-lab/constants/roleplay-lab.constants';
import { AuthPermissions } from 'src/auth/decorators/auth-permissions.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import {
  LabContainerQueryDto,
  StartLabRoleplaySessionDto,
} from '../dto/roleplay-lab-release.dto';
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
  @Get(':scenarioId/portrait')
  @ApiProduces('image/webp')
  @ApiOperation({ summary: "The roleplay's portrait; 404 when it has none" })
  async portrait(
    @Param('scenarioId', ParseIntPipe) scenarioId: number,
    @Query() container: LabContainerQueryDto,
    @CurrentUser() user: TokenUser,
    @Res() res: Response,
  ): Promise<void> {
    const image = await this.counselor.portrait(user.id, scenarioId, container);
    res.set({
      'Content-Type': image.contentType,
      'Cache-Control': ROLEPLAY_LAB_PORTRAIT_CACHE_CONTROL,
    });
    res.send(image.bytes);
  }

  @AuthPermissions([PERMISSIONS.VIEW_SCENARIOS])
  @Get(':scenarioId')
  @ApiOperation({
    summary: 'The join screen: what the call is about and its focus skills',
  })
  brief(
    @Param('scenarioId', ParseIntPipe) scenarioId: number,
    @Query() container: LabContainerQueryDto,
    @CurrentUser() user: TokenUser,
  ): Promise<LabRoleplayBrief> {
    return this.counselor.brief(user.id, scenarioId, container);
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
