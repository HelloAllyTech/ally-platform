import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  ProductHubCreateRoleDto,
  ProductHubDeleteRoleDto,
  ProductHubJobDto,
  ProductHubUpdateRoleDto,
} from '../dto/product-hub-roles.dto';
import type { JobHolder } from '../roles/hub-roles.rules';
import { HubRolesService, type Takeover } from '../roles/hub-roles.service';

type AuthedRequest = { user: { id: number } };

/**
 * Settings › People (12-25): roles, who is in them, and who does each job. Reading needs
 * PRODUCT_HUB; edits also need PRODUCT_HUB_SETTINGS, checked in the service. Every edit answers
 * with the page as it now stands.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/settings')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubRolesController {
  constructor(private readonly roles: HubRolesService) {}

  @Get('roles')
  @ApiOperation({ summary: 'Roles, their people, and who does each job' })
  view(@Req() req: AuthedRequest) {
    return this.roles.view(req.user.id);
  }

  @Post('roles')
  @ApiOperation({ summary: 'Add a role, and the jobs it does' })
  create(@Body() dto: ProductHubCreateRoleDto, @Req() req: AuthedRequest) {
    return this.roles.createRole(dto, req.user.id);
  }

  @Patch('roles/:id')
  @ApiOperation({ summary: 'Rename a role, or change its people' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubUpdateRoleDto,
    @Req() req: AuthedRequest,
  ) {
    return this.roles.updateRole(
      id,
      { ...dto, takeovers: dto.takeovers as Takeover[] | undefined },
      req.user.id,
    );
  }

  /** A POST, because who takes over its jobs goes with it. */
  @Post('roles/:id/delete')
  @HttpCode(200)
  @ApiOperation({ summary: 'Delete a role, saying who takes over its jobs' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductHubDeleteRoleDto,
    @Req() req: AuthedRequest,
  ) {
    return this.roles.deleteRole(
      id,
      (dto.takeovers ?? []) as Takeover[],
      req.user.id,
    );
  }

  @Put('jobs/:key')
  @ApiOperation({ summary: 'Who does a job, in order' })
  setJob(
    @Param('key') key: string,
    @Body() dto: ProductHubJobDto,
    @Req() req: AuthedRequest,
  ) {
    return this.roles.setJob(key, dto.holders as JobHolder[], req.user.id);
  }
}
