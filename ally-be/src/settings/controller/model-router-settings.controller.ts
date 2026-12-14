import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ModelRouterSettingsService } from 'src/llm/router/model-router-settings.service';
import {
  ModelRouterSettingsDto,
  UpdateModelRouterSettingsDto,
} from '../dto/model-router-settings.dto';

/**
 * MESH1: the model router's emergency switch, on the Settings page's AI models
 * tab beside the validated-turn switches, and gated as that page is (Ally admin).
 * On, every switched-on Good Bots job goes straight to its vendor; each instance
 * picks it up within a minute. Builders and visitors see nothing.
 */
@ApiTags('Settings')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('/v1/settings/model-router')
export class ModelRouterSettingsController {
  constructor(private readonly settings: ModelRouterSettingsService) {}

  @Get()
  @RequireFeatureToggle(FeatureToggleKey.SETTINGS)
  @ApiOperation({
    summary: 'Read the model router state and its emergency switch',
  })
  @ApiResponse({ status: 200, type: ModelRouterSettingsDto })
  async get(): Promise<ModelRouterSettingsDto> {
    return this.view(await this.settings.global());
  }

  @Patch()
  @RequireFeatureToggle(FeatureToggleKey.SETTINGS)
  @ApiOperation({
    summary:
      'Turn the emergency switch on or off: every Good Bots call straight to its vendor',
  })
  @ApiResponse({ status: 200, type: ModelRouterSettingsDto })
  async update(
    @Body() body: UpdateModelRouterSettingsDto,
    @CurrentUser() user: TokenUser,
  ): Promise<ModelRouterSettingsDto> {
    return this.view(
      await this.settings.setSendAllDirect(body.sendAllDirect, user.id),
    );
  }

  private view(global: {
    sendAllDirect: boolean;
    updatedBy?: number | null;
    updatedAt?: string | null;
  }): ModelRouterSettingsDto {
    return {
      routerEnabled: this.settings.enabled(),
      jobsOn: [...this.settings.jobsOn()].sort(),
      sendAllDirect: global.sendAllDirect,
      updatedBy: global.updatedBy ?? null,
      updatedAt: global.updatedAt ?? null,
    };
  }
}
