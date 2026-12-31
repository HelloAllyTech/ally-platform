import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { PlatformAdminOnly } from 'src/auth/decorators/platform-admin-only.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import type { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  GrantCreditsDto,
  OpenContentDto,
  SaveOrganisationDto,
} from '../dto/storypot.dto';
import { StorypotShareService } from '../service/storypot-share.service';
import { StorypotRenderService } from '../service/storypot-render.service';
import { StorypotSettingsService } from '../service/storypot-settings.service';
import { StorypotStaffService } from '../service/storypot-staff.service';
import {
  STORYPOT_SETTING_KEYS,
  StorypotSettingKey,
} from '../storypot.constants';

/**
 * Ally staff routes. Unrestricted platform admins only, and only those with the Storypot
 * toggle. Nothing here approves or shares a video, and nothing here returns an organisation's
 * scripts or videos: status only, until a reason is recorded with `open-content`.
 */
@ApiTags('Storypot (staff)')
@Controller('v1/admin/storypot')
@PlatformAdminOnly()
@RequireFeatureToggle(FeatureToggleKey.STORYPOT)
export class StorypotAdminController {
  constructor(
    private readonly render: StorypotRenderService,
    private readonly staff: StorypotStaffService,
    private readonly settings: StorypotSettingsService,
    private readonly sharing: StorypotShareService,
  ) {}

  @Get('organisations')
  listOrganisations(@Query('search') search?: string) {
    return this.staff.listOrganisations(search);
  }

  @Get('organisations/:tenantId')
  getOrganisation(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.staff.getOrganisation(tenantId);
  }

  @Put('organisations/:tenantId')
  saveOrganisation(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() body: SaveOrganisationDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.staff.saveOrganisation(tenantId, body, Number(user.id));
  }

  @Post('organisations/:tenantId/owners/:memberId/resend')
  resendOwner(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ) {
    return this.staff.resendOwnerInvitation(tenantId, memberId);
  }

  @Post('organisations/:tenantId/credits')
  grantCredits(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() body: GrantCreditsDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.staff.grantCredits(
      tenantId,
      body.amount,
      body.note,
      Number(user.id),
    );
  }

  @Post('organisations/:tenantId/open-content')
  openContent(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() body: OpenContentDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.staff.openContent(tenantId, body, Number(user.id));
  }

  @Get('credits')
  credits() {
    return this.staff.creditsOverview();
  }

  @Get('access-log')
  accessLog(@Query('tenantId') tenantId?: string) {
    return this.staff.accessLog(tenantId);
  }

  /** Status only: the reason a video failed, never its script or the video itself. */
  @Get('failed-jobs')
  failedJobs() {
    return this.render.failedJobs();
  }

  /** Status only: where a post failed and why. Never a caption, a token or the video. */
  @Get('failed-posts')
  failedPosts() {
    return this.sharing.failedPosts();
  }

  @Get('settings')
  allSettings() {
    return this.settings.all();
  }

  @Put('settings/:key')
  saveSetting(
    @Param('key') key: string,
    @Body() body: { value: unknown },
    @CurrentUser() user: TokenUser,
  ) {
    if (!(STORYPOT_SETTING_KEYS as readonly string[]).includes(key)) {
      throw new BadRequestException('Unknown setting.');
    }
    return this.settings.set(
      key as StorypotSettingKey,
      body?.value,
      Number(user.id),
    );
  }
}
