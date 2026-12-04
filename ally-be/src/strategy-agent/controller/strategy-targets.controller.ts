import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { STRATEGY_TARGETS } from '../constants/strategy-agent.constants';
import {
  StrategyTargetFocusDto,
  StrategyTargetImportDto,
  StrategyTargetsQueryDto,
} from '../dto/strategy-agent.dto';
import { StrategyRunTrigger } from '../enum/strategy-agent.enum';
import { StrategyTargetsService } from '../service/strategy-targets.service';

type AuthedRequest = { user: { id: number } };

/**
 * Target organisations (chunk 12): the owner's list of organisations Ally wants as clients.
 * Every route needs the platform-only `strategy_agent` toggle. Contract:
 * docs/strategy-agent/api.md → Target organisations.
 */
@ApiTags('Strategy Agent')
@Controller('v1/strategy-agent/targets')
@ApiBearerAuth()
@ApiSecurity('access-token')
export class StrategyTargetsController {
  constructor(private readonly targets: StrategyTargetsService) {}

  @Get('summary')
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({
    summary: 'Totals, segments, focus, research allowance and runs',
  })
  async summary(@Req() req: AuthedRequest) {
    return this.targets.summary(req.user.id);
  }

  @Get()
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: 'One page of the list, filtered and sorted' })
  async list(
    @Query() query: StrategyTargetsQueryDto,
    @Req() req: AuthedRequest,
  ) {
    return this.targets.list(query, req.user.id);
  }

  @Post('import')
  @HttpCode(200)
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Add organisations from a CSV (dryRun previews without saving)',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: STRATEGY_TARGETS.MAX_FILE_BYTES + 1, files: 1 },
    }),
  )
  async import(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: StrategyTargetImportDto,
    @Req() req: AuthedRequest,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Attach a CSV file as "file".');
    }
    return this.targets.importCsv({
      buffer: file.buffer,
      fileName: file.originalname ?? 'upload.csv',
      dryRun: body.dryRun === 'true',
      userId: req.user.id,
    });
  }

  @Put('focus')
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: 'Set or clear the segment to research first' })
  async focus(@Body() body: StrategyTargetFocusDto, @Req() req: AuthedRequest) {
    return this.targets.setFocus(body.focus ?? null, req.user.id);
  }

  @Post('research')
  @HttpCode(200)
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: 'Research the next organisations in the focus now' })
  async research() {
    return this.targets.queueResearch(StrategyRunTrigger.MANUAL);
  }

  @Delete()
  @RequireFeatureToggle(FeatureToggleKey.STRATEGY_AGENT)
  @ApiOperation({ summary: 'Remove the whole list, its imports and the focus' })
  async clear() {
    return this.targets.clear();
  }
}
