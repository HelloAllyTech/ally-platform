import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import {
  ReleaseLabRoleplayDto,
  SetLabReleaseAudienceDto,
  SetLabReleaseDebriefDto,
  SetLabReleaseOrganizationsDto,
  SignOffLabRoleplayDto,
} from '../dto/roleplay-lab-release.dto';
import { LabSignoffView } from '../type/roleplay-lab-release.types';
import {
  LabAudienceView,
  LabReleaseHistoryItem,
  LabReleaseOverviewItem,
  LabReleaseView,
  LabTenantReleaseItem,
  RoleplayLabReleaseService,
} from '../service/roleplay-lab-release.service';

/** Reading: the Lab toggle and system access (Ally staff). */
const READ = () => RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB);
/** Changing: also the scenario-tenant permission, as for any Simulation. */
const WRITE = () =>
  RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB, {
    permissions: [PERMISSIONS.SYSTEM_ACCESS, PERMISSIONS.EDIT_SCENARIO_TENANT],
  });

/**
 * Releasing Lab roleplays to organizations and picking who sees them — Ally
 * staff only, from the admin console's Lab tab and organization page.
 * Organizations' own admins have no route here.
 */
@ApiTags('Roleplay Lab releases')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'roleplay-lab/releases', version: '1' })
export class RoleplayLabReleaseController {
  constructor(private readonly releases: RoleplayLabReleaseService) {}

  @READ()
  @Get()
  @ApiOperation({
    summary:
      'Every Lab roleplay: whether its test cases let it be sent, and where it is sent',
  })
  overview(): Promise<{ roleplays: LabReleaseOverviewItem[] }> {
    return this.releases.overview();
  }

  @READ()
  @Get('signoffs/:roleplayId')
  @ApiOperation({
    summary: 'Every staff sign-off on a Lab roleplay, newest first',
  })
  signoffs(
    @Param('roleplayId') roleplayId: string,
  ): Promise<{ signoffs: LabSignoffView[] }> {
    return this.releases.signoffHistory(roleplayId.slice(0, 80));
  }

  /**
   * Any staff with Lab access may sign (decision 1): the Lab toggle and system
   * access, no clinical or scenario permission.
   */
  @READ()
  @Post('signoffs')
  @ApiOperation({
    summary:
      'Staff sign-off on the story version the Lab runs now (refused until every automated check passes for it)',
  })
  signOff(
    @Body() dto: SignOffLabRoleplayDto,
    @CurrentUser() user: TokenUser,
  ): Promise<LabSignoffView> {
    return this.releases.signOff(user.id, dto);
  }

  @READ()
  @Get('organizations/:tenantId')
  @ApiOperation({
    summary: 'The released Lab roleplays as one organization has them',
  })
  forTenant(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
  ): Promise<{ items: LabTenantReleaseItem[] }> {
    return this.releases.forTenant(tenantId);
  }

  @READ()
  @Get(':scenarioId/history')
  @ApiOperation({ summary: 'Who released, withdrew or changed it, and when' })
  history(
    @Param('scenarioId', ParseIntPipe) scenarioId: number,
  ): Promise<{ events: LabReleaseHistoryItem[] }> {
    return this.releases.history(scenarioId);
  }

  @WRITE()
  @Post()
  @ApiOperation({
    summary:
      'Send a Lab roleplay to organizations (refused unless every test case passes on the current code). Nobody sees it until groups are picked.',
  })
  release(
    @Body() dto: ReleaseLabRoleplayDto,
    @CurrentUser() user: TokenUser,
  ): Promise<LabReleaseView> {
    return this.releases.release(user.id, dto);
  }

  @WRITE()
  @Put(':scenarioId/organizations')
  @ApiOperation({ summary: 'Change which organizations have it' })
  setOrganizations(
    @Param('scenarioId', ParseIntPipe) scenarioId: number,
    @Body() dto: SetLabReleaseOrganizationsDto,
    @CurrentUser() user: TokenUser,
  ): Promise<LabReleaseView> {
    return this.releases.setOrganizations(user.id, scenarioId, dto);
  }

  @WRITE()
  @Put(':scenarioId/organizations/:tenantId/audience')
  @ApiOperation({
    summary:
      'Who in one organization sees it: everyone, some groups, or nobody yet',
  })
  setAudience(
    @Param('scenarioId', ParseIntPipe) scenarioId: number,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: SetLabReleaseAudienceDto,
    @CurrentUser() user: TokenUser,
  ): Promise<LabAudienceView> {
    return this.releases.setAudience(user.id, scenarioId, tenantId, dto);
  }

  @WRITE()
  @Put(':scenarioId/debrief')
  @ApiOperation({
    summary:
      'Whether counselors get a debrief after their call (the debrief engine’s own switches still apply)',
  })
  setDebrief(
    @Param('scenarioId', ParseIntPipe) scenarioId: number,
    @Body() dto: SetLabReleaseDebriefDto,
    @CurrentUser() user: TokenUser,
  ): Promise<LabReleaseView> {
    return this.releases.setDebrief(user.id, scenarioId, dto.debrief);
  }

  @WRITE()
  @Post(':scenarioId/withdraw')
  @ApiOperation({
    summary: 'Hide it from new plays everywhere (past sessions stay)',
  })
  withdraw(
    @Param('scenarioId', ParseIntPipe) scenarioId: number,
    @CurrentUser() user: TokenUser,
  ): Promise<LabReleaseView> {
    return this.releases.withdraw(user.id, scenarioId);
  }
}
