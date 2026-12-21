import { Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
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
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  LabRoleplayDetails,
  RoleplayLabConvertService,
} from '../service/roleplay-lab-convert.service';

/**
 * A released Lab roleplay as Studio sees it: what the Lab built (for the view and edit pages),
 * and turning it into a normal roleplay so the Roleplay Agent can keep building it.
 */
@ApiTags('Learn — Lab roleplays')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'learn/lab-roleplays', version: '1' })
export class LabRoleplayStudioController {
  constructor(private readonly convertService: RoleplayLabConvertService) {}

  @AuthPermissions([PERMISSIONS.VIEW_ADMIN_SCENARIO])
  @Get(':scenarioId/studio-details')
  @ApiOperation({
    summary:
      'What the Lab built for this released roleplay: character, opening line, brief, skills, languages, voice',
  })
  details(
    @Param('scenarioId', ParseIntPipe) scenarioId: number,
  ): Promise<LabRoleplayDetails> {
    return this.convertService.details(scenarioId);
  }

  // Ally staff only, like every other Lab release change: a Lab roleplay is shared by every
  // organization it is released to, so an organization's own admin must not convert it for all.
  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB, {
    permissions: [PERMISSIONS.SYSTEM_ACCESS, PERMISSIONS.EDIT_SCENARIO_TENANT],
  })
  @Post(':scenarioId/convert')
  @ApiOperation({
    summary:
      'Turn a released Lab roleplay into a normal roleplay (stays live) so it can be changed in Studio',
  })
  convert(
    @Param('scenarioId', ParseIntPipe) scenarioId: number,
    @CurrentUser() user: TokenUser,
  ): Promise<{ scenarioId: number }> {
    return this.convertService.convert(user.id, scenarioId);
  }
}
