import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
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
import { AgentLessonsService } from '../generator/agent-lessons.service';

type AuthedRequest = { user: { id: number } };

/**
 * 12-25: Settings › Agent: what the Hub agent learned, and how often the product owners went
 * against its doubts. The service refuses anyone who doesn't look after Settings.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub/hub-agent')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubAgentLessonsController {
  constructor(private readonly lessons: AgentLessonsService) {}

  @Get('lessons')
  @ApiOperation({ summary: 'What the Hub agent learned about writing' })
  list(@Req() req: AuthedRequest) {
    return this.lessons.list(req.user.id);
  }

  @Post('lessons/:id/remove')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a lesson; it is not learned again' })
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.lessons.remove(req.user.id, id);
  }

  @Post('lessons/:id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Undo a change the agent made to its lessons' })
  restore(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.lessons.restore(req.user.id, id);
  }

  @Get('results')
  @ApiOperation({
    summary: 'Per month, how many proposals were accepted, edited or rejected',
  })
  results(@Req() req: AuthedRequest) {
    return this.lessons.results(req.user.id);
  }

  @Get('overrules')
  @ApiOperation({
    summary: 'Per check, what product owners decided on proposals it doubted',
  })
  overrules(@Req() req: AuthedRequest) {
    return this.lessons.overrules(req.user.id);
  }
}
