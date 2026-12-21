import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { wisdomEnabled } from 'src/shelf/shelf-switch';
import { WisdomService } from './wisdom.service';

export class WisdomDecisionDto {
  @ApiPropertyOptional({ description: 'Why (kept with the decision)' })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string;
}

export class WisdomSnoozeDto extends WisdomDecisionDto {
  @ApiPropertyOptional({ description: 'Days (default 14, at most 90)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  days?: number;
}

export class PublicBenchmarkDto {
  @ApiProperty() @IsString() @MaxLength(120) name!: string;

  @ApiProperty({ description: 'YYYY-MM-DD' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  onDate!: string;

  @ApiProperty() @IsString() @MaxLength(160) model!: string;

  @ApiProperty({ description: 'The kind of job it measures' })
  @IsString()
  @MaxLength(80)
  jobType!: string;

  @ApiProperty({ description: '0 to 1' })
  @IsNumber()
  @Min(0)
  @Max(1)
  score!: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  link?: string | null;
}

/**
 * MESH5 §2e: Ally admin → Models & routing → Proposals. The same gate as the rest of Models &
 * routing. While `MESH_WISDOM_ENABLED` is off every route answers 404, as if it were not there.
 */
@ApiTags('Model router (Ally admin)')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.MANAGE_COSTS)
@Controller('v1/admin/model-router/wisdom')
export class WisdomController {
  constructor(private readonly wisdom: WisdomService) {}

  @Get()
  @ApiOperation({
    summary:
      'Scores (as the evidence rule allows), proposals, public benchmarks and the default history',
  })
  overview() {
    this.on();
    return this.wisdom.overview();
  }

  @Post('run')
  @ApiOperation({ summary: 'Run tonight’s scores and proposals now' })
  run() {
    this.on();
    return this.wisdom.nightly();
  }

  @Post('proposals/:id/approve')
  @ApiOperation({ summary: 'Approve: Ally’s default for the job changes' })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: WisdomDecisionDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.on();
    return this.wisdom.approve(id, Number(user.id), body?.note);
  }

  @Post('proposals/:id/reject')
  @ApiOperation({ summary: 'Reject a proposal' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: WisdomDecisionDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.on();
    return this.wisdom.reject(id, Number(user.id), body?.note);
  }

  @Post('proposals/:id/snooze')
  @ApiOperation({ summary: 'Snooze a proposal' })
  snooze(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: WisdomSnoozeDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.on();
    return this.wisdom.snooze(id, Number(user.id), body?.days, body?.note);
  }

  @Post('proposals/:id/rollback')
  @ApiOperation({ summary: 'Roll an approved proposal back in one click' })
  rollback(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: WisdomDecisionDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.on();
    return this.wisdom.rollback(id, Number(user.id), body?.note);
  }

  @Post('benchmarks')
  @ApiOperation({ summary: 'Add a public benchmark' })
  addBenchmark(
    @Body() body: PublicBenchmarkDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.on();
    return this.wisdom.addBenchmark(body, Number(user.id));
  }

  @Put('benchmarks/:id')
  @ApiOperation({ summary: 'Change a public benchmark' })
  updateBenchmark(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: PublicBenchmarkDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.on();
    return this.wisdom.updateBenchmark(id, body, Number(user.id));
  }

  @Delete('benchmarks/:id')
  @ApiOperation({ summary: 'Remove a public benchmark' })
  removeBenchmark(@Param('id', ParseUUIDPipe) id: string) {
    this.on();
    return this.wisdom.removeBenchmark(id);
  }

  private on() {
    if (!wisdomEnabled()) throw new NotFoundException();
  }
}
