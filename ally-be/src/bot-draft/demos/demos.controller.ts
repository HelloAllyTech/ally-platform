import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { AssistantScope } from '../../chatbot/access/chatbot-role.decorator';
import { DemosService } from './demos.service';

const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

/**
 * Good Bots → Demos: every template as a published web bot. Only the accounts in
 * DEMO_VIEWER_EMAILS may use it; anyone else gets 404 (access answers `allowed: false`, so the
 * header can hide the button without an error).
 */
@ApiTags('Good Bots demos')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('v1/demos')
export class DemosController {
  constructor(private readonly demos: DemosService) {}

  @Get('access')
  @AssistantScope('create')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  // FX21 TA-11: every builder's header asks this. It reads only the caller's own email, so a
  // builder held to one organisation gets `allowed: false`, not a 403 and an error toast.
  @CallerScopedRoute()
  @ApiOperation({ summary: 'Whether the caller may see Demos' })
  async access() {
    return { allowed: await this.demos.allowed() };
  }

  @Get()
  @AssistantScope('create')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Every template with its demo bot, if one exists' })
  list() {
    return this.demos.list();
  }

  @Post('enter/:publicId')
  @HttpCode(HttpStatus.OK)
  @AssistantScope('create')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Open one of your own demo pages without an emailed code',
  })
  enter(
    @Param('publicId') publicId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.demos.enter(publicId, req, res);
  }

  @Post(':templateId')
  @HttpCode(HttpStatus.OK)
  @AssistantScope('create')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Make the demo bot for a template (or return the one that exists)',
  })
  make(@Param('templateId') templateId: string) {
    return this.demos.make(templateId);
  }
}
