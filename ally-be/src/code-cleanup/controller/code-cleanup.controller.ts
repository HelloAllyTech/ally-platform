import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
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
  CreateProposalDto,
  EndpointEvidenceDto,
  EvidenceWindowDto,
} from '../dto/code-cleanup.dto';
import { CleanupEvidenceService } from '../service/cleanup-evidence.service';
import { CleanupProposalsService } from '../service/cleanup-proposals.service';

type AuthedRequest = { user: { id: number } };

/**
 * What the code cleanup routine (`.claude/skills/code-cleanup`) reads and asks, through the Ally
 * MCP's admin tools. Needs PRODUCT_HUB, because its questions are answered in Decisions.
 */
@ApiTags('Code cleanup')
@Controller('v1/code-cleanup')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class CodeCleanupController {
  constructor(
    private readonly evidence: CleanupEvidenceService,
    private readonly proposals: CleanupProposalsService,
  ) {}

  @Get('evidence/endpoints')
  @ApiOperation({ summary: 'API routes nobody (or hardly anybody) called' })
  endpoints(@Query() query: EndpointEvidenceDto) {
    return this.evidence.endpoints(query.days, query.maxHits);
  }

  @Get('evidence/tables')
  @ApiOperation({ summary: 'Database tables nothing writes to' })
  tables() {
    return this.evidence.tables();
  }

  @Get('evidence/toggles')
  @ApiOperation({ summary: 'How many people have each admin feature on' })
  toggles() {
    return this.evidence.toggles();
  }

  @Get('evidence/screens')
  @ApiOperation({ summary: 'Web screens people opened, least opened first' })
  screens(@Query() query: EvidenceWindowDto) {
    return this.evidence.screens(query.days);
  }

  @Get('proposals')
  @ApiOperation({ summary: 'My cleanup questions and what I decided' })
  list(@Req() req: AuthedRequest) {
    return this.proposals.list(req.user.id);
  }

  @Post('proposals')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ask me whether something can go (safe to repeat)' })
  create(@Body() dto: CreateProposalDto, @Req() req: AuthedRequest) {
    return this.proposals.create(req.user.id, dto);
  }

  @Delete('proposals/:slug')
  @ApiOperation({ summary: 'Take back a cleanup question not yet answered' })
  async withdraw(@Param('slug') slug: string) {
    return { withdrawn: await this.proposals.withdraw(slug) };
  }
}
