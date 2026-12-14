import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Put,
  Query,
} from '@nestjs/common';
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
import {
  GoldenLinesQueryDto,
  LabelTurnDto,
  RateLineDto,
} from './roleplay-lab-wisdom.dto';
import { RoleplayLabFailureService } from './service/roleplay-lab-failure.service';
import { RoleplayLabLedgerService } from './service/roleplay-lab-ledger.service';
import {
  RoleplayLabRatingsService,
  RunRatings,
} from './service/roleplay-lab-ratings.service';
import { FAILURE_KINDS, RATING_REASONS } from './wisdom';

/**
 * The admin side of the Lab's private wisdom store: rating character lines
 * and labelling counselor turns in a run review, and the read-only Wisdom
 * view. Gated by the `roleplay_lab` toggle like every Lab route; any staff
 * member's rating counts the same.
 */
@ApiTags('Roleplay Lab — Wisdom')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'roleplay-lab', version: '1' })
export class RoleplayLabWisdomController {
  constructor(
    private readonly ratings: RoleplayLabRatingsService,
    private readonly ledger: RoleplayLabLedgerService,
    private readonly failures: RoleplayLabFailureService,
  ) {}

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('runs/:ref/ratings')
  @ApiOperation({
    summary: "A run's line ratings and turn labels: counts, and your own",
  })
  runRatings(
    @Param('ref') ref: string,
    @CurrentUser() user: TokenUser,
  ): Promise<RunRatings> {
    return this.ratings.forRun(ref, user.id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Put('runs/:ref/lines/:seq/rating')
  @ApiOperation({
    summary:
      'Rate a character line real or not real (with a reason). Rating again replaces yours.',
  })
  rateLine(
    @Param('ref') ref: string,
    @Param('seq', ParseIntPipe) seq: number,
    @Body() dto: RateLineDto,
    @CurrentUser() user: TokenUser,
  ): Promise<RunRatings> {
    return this.ratings.rateLine(ref, seq, user.id, dto);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Put('runs/:ref/turns/:seq/labels')
  @ApiOperation({
    summary:
      'Label a counselor turn with the behaviours heard in it. Labelling again replaces yours.',
  })
  labelTurn(
    @Param('ref') ref: string,
    @Param('seq', ParseIntPipe) seq: number,
    @Body() dto: LabelTurnDto,
    @CurrentUser() user: TokenUser,
  ): Promise<RunRatings> {
    return this.ratings.labelTurn(ref, seq, user.id, dto);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('wisdom')
  @ApiOperation({
    summary:
      'The Wisdom view: lessons with evidence and confidence, failures by kind, observer agreement, judge calibration, variants and benchmark rounds',
  })
  async wisdom() {
    const [ledger, failures, gold, calibration, counts, golden] =
      await Promise.all([
        this.ledger.overview(),
        this.failures.summary(),
        this.ratings.goldSet(),
        this.ratings.calibration(),
        this.ratings.counts(),
        this.ratings.goldenLines({ limit: 30 }),
      ]);
    return {
      ...ledger,
      failures,
      goldSet: gold,
      calibration,
      counts,
      goldenLines: golden.lines,
      ratingReasons: RATING_REASONS,
      failureKinds: FAILURE_KINDS,
    };
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('wisdom/golden-lines')
  @ApiOperation({ summary: 'Golden lines, searched by situation' })
  goldenLines(@Query() query: GoldenLinesQueryDto) {
    return this.ratings.goldenLines({
      ...query,
      behaviour: query.behaviour?.toUpperCase(),
      code: query.code?.toUpperCase(),
      ingredient: query.ingredient?.toUpperCase(),
    });
  }
}
