import { Controller, Post } from '@nestjs/common';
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
import { ManualWeeklyAgentService } from '../service/manual-weekly-agent.service';

/**
 * The agent half of the manual's admin surface: Run now. Same gate as the core admin controller
 * (Roadmap Manage toggle, 404 while Roadmap v2 is off). Coding agents reach the manual through the
 * one Ally MCP (`src/ally-mcp`), whose keys are made in the profile menu → Connect Claude Code.
 */
@ApiTags('Product Manual')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'product-manual/admin', version: '1' })
export class ManualAgentAdminController {
  constructor(private readonly weekly: ManualWeeklyAgentService) {}

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP_MANAGE)
  @Post('run')
  @ApiOperation({
    summary:
      'Run the weekly agent now (same guards as the schedule; 409 when off, out of budget or already running)',
  })
  async runNow(@CurrentUser() user: TokenUser): Promise<{ runId: string }> {
    return this.weekly.start(user.id);
  }
}
