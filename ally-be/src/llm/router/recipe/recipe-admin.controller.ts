import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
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
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  ConfirmedAction,
  ConfirmFields,
} from 'src/common/confirmed-action/confirmed-action';
import { RecipeRehearsalService } from './recipe-rehearsal.service';
import { SafetyModelService } from './safety-model.service';

export class StartSafetyCheckDto {
  @ApiProperty() @IsString() @MaxLength(64) job!: string;
  @ApiProperty({ description: 'OpenRouter id from Ally’s list' })
  @IsString()
  @MaxLength(120)
  model!: string;

  @ApiPropertyOptional({
    description: 'Typed by the staff member when the model is weaker',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  confirmation?: string;
}

export class RehearsalDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  chatbotIds?: string[];

  @ApiPropertyOptional({ description: 'Past messages replayed per bot' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(20)
  sample?: number;
}

/** FX17 A: convert the bots a finished rehearsal matched, by name and count. */
export class ConvertMatchedDto extends ConfirmFields {
  @ApiProperty({ type: [String], description: 'Bots matched in that run' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  chatbotIds!: string[];
}

/**
 * MESH3: Good Bots admin → Models & routing, for Ally staff only (the same gate as the rest of it).
 *
 * - **Safety models** (decision 1, 16 Dec): a bot's crisis classifier and reply check change only
 *   here, through the guarded path: a warning and a typed confirmation, the crisis suite in every
 *   language the bot uses, and Apply only after a pass. Builders and the manager never reach it.
 * - **Dress rehearsal**: the converter's report before anything is switched on, and conversion.
 * - **Back to before the recipe**: one bot's recipe emptied.
 *
 * Every route answers 404 while `MESH_RECIPE_ENABLED` is off.
 */
@ApiTags('Model router (Ally admin)')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.MANAGE_COSTS)
@Controller('v1/admin/model-router/recipe')
export class RecipeAdminController {
  constructor(
    private readonly safety: SafetyModelService,
    private readonly rehearsal: RecipeRehearsalService,
  ) {}

  @Get('bots/:id/safety-models')
  @ApiOperation({
    summary: 'A bot’s safety models, Ally’s list and the past checks',
  })
  safetyModels(@Param('id', ParseUUIDPipe) id: string) {
    return this.safety.view(id);
  }

  @Post('bots/:id/safety-models/checks')
  @ApiOperation({
    summary:
      'Run the crisis suite on a candidate safety model (every language the bot uses)',
  })
  startCheck(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: StartSafetyCheckDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.safety.start(id, body, Number(user.id));
  }

  @Get('bots/:id/safety-models/checks/:checkId')
  @ApiOperation({ summary: 'One check: its languages and result' })
  async check(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('checkId', ParseUUIDPipe) checkId: string,
  ) {
    const check = await this.safety.check(checkId);
    if (check.chatbotId !== id) throw new NotFoundException();
    return check;
  }

  @Post('bots/:id/safety-models/checks/:checkId/apply')
  @ApiOperation({ summary: 'Put a passed safety model live on this bot' })
  apply(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('checkId', ParseUUIDPipe) checkId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.safety.apply(id, checkId, Number(user.id));
  }

  @Delete('bots/:id/safety-models/:job')
  @ApiOperation({ summary: 'Back to Ally’s model for this safety job' })
  async reset(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('job') job: string,
  ) {
    await this.safety.reset(id, job);
    return { ok: true };
  }

  @Post('rehearsal/plan')
  @ApiOperation({
    summary: 'What a dress rehearsal would run (counts), before it runs',
  })
  plan(@Body() body: RehearsalDto) {
    return this.rehearsal.plan(body);
  }

  @Post('rehearsal')
  @ApiOperation({
    summary:
      'Run the dress rehearsal; returns the report. It never converts (FX17 A)',
  })
  run(@Body() body: RehearsalDto) {
    return this.rehearsal.run(body);
  }

  @Post('rehearsal/:runId/convert')
  @ConfirmedAction('recipe.convert')
  @ApiOperation({
    summary:
      'Convert bots a finished rehearsal matched: their ids and their number as `confirm`',
  })
  convert(
    @Param('runId', ParseUUIDPipe) runId: string,
    @Body() body: ConvertMatchedDto,
  ) {
    return this.rehearsal.convertMatched(runId, body);
  }

  @Get('rehearsal/:runId')
  @ApiOperation({ summary: 'A rehearsal’s report' })
  report(@Param('runId', ParseUUIDPipe) runId: string) {
    return this.rehearsal.report(runId);
  }

  @Post('bots/:id/rollback')
  @ApiOperation({ summary: 'Back to before the recipe, for one bot' })
  async rollback(@Param('id', ParseUUIDPipe) id: string) {
    await this.rehearsal.rollback(id);
    return { ok: true };
  }
}
