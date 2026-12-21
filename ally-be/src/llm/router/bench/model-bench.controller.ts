import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  BENCH_CANDIDATE_IDS,
  BENCH_SETS,
  BenchCandidate,
  BenchSet,
} from './model-bench.constants';
import { ModelBenchService } from './model-bench.service';

export class BenchConfigDto {
  @ApiProperty({
    description: 'The test bot the crisis and answer sets run on',
  })
  @IsUUID()
  chatbotId!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(80)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  jobs!: string[];

  @ApiProperty({ enum: BENCH_CANDIDATE_IDS, isArray: true })
  @IsArray()
  @IsIn(BENCH_CANDIDATE_IDS, { each: true })
  candidates!: BenchCandidate[];

  @ApiProperty({ enum: BENCH_SETS, isArray: true })
  @IsArray()
  @IsIn(BENCH_SETS, { each: true })
  sets!: BenchSet[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(16, { each: true })
  languages?: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'MESH5: models to run one by one, on the wisdom jobs chosen (model wisdom on only)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsString({ each: true })
  @MaxLength(160, { each: true })
  models?: string[];
}

export class StartBenchDto extends BenchConfigDto {
  @ApiProperty({ description: 'The admin confirmed the expected cost' })
  @IsBoolean()
  confirmed!: boolean;
}

/**
 * MESH1: Good Bots admin → Models & routing → Test bench. Ally admins with system access (the
 * same gate as the rest of Models & routing). Runs in the background; it never changes a mapping.
 */
@ApiTags('Model router (Ally admin)')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.MANAGE_COSTS)
@Controller('v1/admin/model-router/bench')
export class ModelBenchController {
  constructor(private readonly bench: ModelBenchService) {}

  @Get('options')
  @ApiOperation({
    summary: 'The jobs, routes, sets and languages a bench can run',
  })
  options() {
    return this.bench.options();
  }

  @Post('estimate')
  @ApiOperation({
    summary: 'The expected cost of a bench run, before it starts',
  })
  estimate(@Body() body: BenchConfigDto) {
    return this.bench.estimate(body);
  }

  @Post()
  @ApiOperation({ summary: 'Start a bench run (after confirming its cost)' })
  start(@Body() body: StartBenchDto, @CurrentUser() user: TokenUser) {
    const { confirmed, ...config } = body;
    return this.bench.start(config, confirmed, Number(user.id));
  }

  @Get('runs')
  @ApiOperation({ summary: 'Past bench runs, newest first' })
  list(@Query('limit') limit?: string) {
    return this.bench.list(limit ? Number(limit) || 20 : 20);
  }

  @Get('runs/:id')
  @ApiOperation({
    summary: 'One bench run: progress, results and per-job figures',
  })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.bench.get(id);
  }

  @Post('runs/:id/cancel')
  @ApiOperation({ summary: 'Stop a running bench run' })
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.bench.cancel(id);
  }
}
