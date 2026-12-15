import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { PlatformAdminOnly } from 'src/auth/decorators/platform-admin-only.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { TenantScopeService } from 'src/authorization/service/tenant-scope.service';
import { PartnerSsoConfigService } from '../service/partner-sso-config.service';
import {
  PartnerSsoConfigView,
  UpdatePartnerSsoConfigDto,
} from '../dto/partner-sso-config.dto';

/** Same gate as editing an organisation (PATCH /v1/tenants/:id). */
const ORG_EDIT_GATE = { permissions: [PERMISSIONS.EDIT_TENANT] };

/**
 * Super admin → Organisation → Partner single sign-on.
 *
 * Platform admins only, and never an organisation-restricted one: a public key
 * on file lets its holder sign in as any learner of that organisation, the
 * same reach as impersonation, which restricted admins are refused too.
 */
@ApiTags('Partner SSO (admin)')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/admin/partner-sso/tenants')
export class PartnerSsoAdminController {
  constructor(
    private readonly configs: PartnerSsoConfigService,
    private readonly tenantScope: TenantScopeService,
  ) {}

  @Get(':tenantId')
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.USERS, ORG_EDIT_GATE)
  @ApiOperation({ summary: "Read an organisation's partner SSO settings" })
  async get(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @CurrentUser() user: TokenUser,
  ): Promise<PartnerSsoConfigView> {
    await this.assertUnrestricted(user);
    return this.configs.get(tenantId);
  }

  @Put(':tenantId')
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.USERS, ORG_EDIT_GATE)
  @ApiOperation({ summary: "Change an organisation's partner SSO settings" })
  async update(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: UpdatePartnerSsoConfigDto,
    @CurrentUser() user: TokenUser,
  ): Promise<PartnerSsoConfigView> {
    await this.assertUnrestricted(user);
    return this.configs.update(tenantId, dto, Number(user.id));
  }

  private async assertUnrestricted(user: TokenUser): Promise<void> {
    if (await this.tenantScope.isRestricted(Number(user.id))) {
      throw new ForbiddenException(
        'Organisation-restricted admins cannot manage partner sign-on',
      );
    }
  }
}
