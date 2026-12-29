import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  GENERATOR_LIMITS,
  HUB_AGENT_BOUNDS,
} from '../generator/generator.constants';

/** Chunk 13g: Settings › Hub agent. Bounds are checked again in generator.rules.ts. */
export class ProductHubHubAgentSettingsDto {
  @ApiPropertyOptional({ description: 'The weekly run is on' })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ description: 'Day of the week (IST), 0 = Sunday' })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.weekday[0])
  @Max(HUB_AGENT_BOUNDS.weekday[1])
  weekday?: number;

  @ApiPropertyOptional({
    description: 'Hour of the day (IST) the run starts from',
  })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.hourIst[0])
  @Max(HUB_AGENT_BOUNDS.hourIst[1])
  hourIst?: number;

  @ApiPropertyOptional({ description: 'Drafts one run may write (N)' })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.maxDrafts[0])
  @Max(HUB_AGENT_BOUNDS.maxDrafts[1])
  maxDrafts?: number;

  @ApiPropertyOptional({
    description: 'Opportunities a day the agent aims for (0 = none)',
  })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.minPerDay[0])
  @Max(HUB_AGENT_BOUNDS.minPerDay[1])
  minPerDay?: number;

  @ApiPropertyOptional({ description: 'Opportunities a day, at most' })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.maxPerDay[0])
  @Max(HUB_AGENT_BOUNDS.maxPerDay[1])
  maxPerDay?: number;

  @ApiPropertyOptional({ description: 'Questions per Opportunity, at least' })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.questionsMin[0])
  @Max(HUB_AGENT_BOUNDS.questionsMin[1])
  questionsMin?: number;

  @ApiPropertyOptional({ description: 'Questions per Opportunity, at most' })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.questionsMax[0])
  @Max(HUB_AGENT_BOUNDS.questionsMax[1])
  questionsMax?: number;

  @ApiPropertyOptional({
    description:
      'Questions a day for whoever decides, from every agent and person together',
  })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.questionsPerDay[0])
  @Max(HUB_AGENT_BOUNDS.questionsPerDay[1])
  questionsPerDay?: number;

  @ApiPropertyOptional({
    description: 'Drafts waiting at once; a full queue skips the run',
  })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.queueMax[0])
  @Max(HUB_AGENT_BOUNDS.queueMax[1])
  queueMax?: number;

  @ApiPropertyOptional({
    description: 'Monthly budget in USD; a run may spend a quarter',
  })
  @IsOptional()
  @IsNumber()
  @Min(HUB_AGENT_BOUNDS.monthlyUsd[0])
  @Max(HUB_AGENT_BOUNDS.monthlyUsd[1])
  monthlyUsd?: number;

  @ApiPropertyOptional({
    description:
      'Monthly budget in USD for every agent together; 0: each keeps its own limit',
  })
  @IsOptional()
  @IsNumber()
  @Min(HUB_AGENT_BOUNDS.sharedMonthlyUsd[0])
  @Max(HUB_AGENT_BOUNDS.sharedMonthlyUsd[1])
  sharedMonthlyUsd?: number;

  @ApiPropertyOptional({ description: 'Signals a theme needs' })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.evidenceMinSignals[0])
  @Max(HUB_AGENT_BOUNDS.evidenceMinSignals[1])
  evidenceMinSignals?: number;

  @ApiPropertyOptional({ description: "Of them, people's notes" })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.evidenceMinPersonNotes[0])
  @Max(HUB_AGENT_BOUNDS.evidenceMinPersonNotes[1])
  evidenceMinPersonNotes?: number;

  @ApiPropertyOptional({
    description: 'One draft in this many may explore (0 = none)',
  })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.explorationOneIn[0])
  @Max(HUB_AGENT_BOUNDS.explorationOneIn[1])
  explorationOneIn?: number;

  @ApiPropertyOptional({
    description: 'Days before unanswered questions go to the product owner',
  })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.questionDays[0])
  @Max(HUB_AGENT_BOUNDS.questionDays[1])
  questionDays?: number;

  @ApiPropertyOptional({ description: 'Source key → on/off' })
  @IsOptional()
  @IsObject()
  sources?: Record<string, boolean>;

  @ApiPropertyOptional({
    description:
      'Weekly runs propose candidate cards; only 👍 ones are drafted',
  })
  @IsOptional()
  @IsBoolean()
  candidateCards?: boolean;

  @ApiPropertyOptional({
    description:
      'The agent reads its lessons and accepted examples when it writes a proposal',
  })
  @IsOptional()
  @IsBoolean()
  useLessons?: boolean;

  @ApiPropertyOptional({
    description:
      "This agent does the PM Agent's work: the PM Agent starts no runs while this agent is on",
  })
  @IsOptional()
  @IsBoolean()
  runsPmJobs?: boolean;

  @ApiPropertyOptional({
    description:
      'The agent writes up its strongest ideas; off, product owners pick from short cards first',
  })
  @IsOptional()
  @IsBoolean()
  autoDraft?: boolean;

  @ApiPropertyOptional({ description: 'Hypothesis bets count as lanes' })
  @IsOptional()
  @IsBoolean()
  laneHypotheses?: boolean;

  @ApiPropertyOptional({ description: 'Candidates one weekly run proposes' })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.candidatesPerRun[0])
  @Max(HUB_AGENT_BOUNDS.candidatesPerRun[1])
  candidatesPerRun?: number;

  @ApiPropertyOptional({
    description: 'Percent of candidates from strategy lanes',
  })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.bucketLane[0])
  @Max(HUB_AGENT_BOUNDS.bucketLane[1])
  bucketLane?: number;

  @ApiPropertyOptional({ description: 'Percent from emerging themes' })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.bucketEmerging[0])
  @Max(HUB_AGENT_BOUNDS.bucketEmerging[1])
  bucketEmerging?: number;

  @ApiPropertyOptional({ description: 'Percent wildcards' })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.bucketWildcard[0])
  @Max(HUB_AGENT_BOUNDS.bucketWildcard[1])
  bucketWildcard?: number;

  @ApiPropertyOptional({
    description: 'Accepted Opportunities before "Could this be a strategy?"',
  })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.promotionAccepts[0])
  @Max(HUB_AGENT_BOUNDS.promotionAccepts[1])
  promotionAccepts?: number;

  @ApiPropertyOptional({
    description: 'Kinds of source before "Could this be a strategy?"',
  })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.promotionSources[0])
  @Max(HUB_AGENT_BOUNDS.promotionSources[1])
  promotionSources?: number;

  @ApiPropertyOptional({ description: 'Weeks before "Not yet" asks again' })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.strategyAskAgainWeeks[0])
  @Max(HUB_AGENT_BOUNDS.strategyAskAgainWeeks[1])
  strategyAskAgainWeeks?: number;

  @ApiPropertyOptional({ description: 'Weeks before a quiet lane is reported' })
  @IsOptional()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.laneSilentWeeks[0])
  @Max(HUB_AGENT_BOUNDS.laneSilentWeeks[1])
  laneSilentWeeks?: number;

  @ApiPropertyOptional({
    description: 'Source key → weight when ranking (0-3)',
  })
  @IsOptional()
  @IsObject()
  sourceWeights?: Record<string, number>;

  @ApiPropertyOptional({
    description: 'Theme key → lane, emerging or out (null removes the move)',
  })
  @IsOptional()
  @IsObject()
  themeBuckets?: Record<string, string | null>;
}

export class ProductHubDraftAnswerDto {
  @ApiPropertyOptional({ description: 'Index of the proposed answer picked' })
  @IsOptional()
  @IsInt()
  @Min(0)
  chosen?: number;

  @ApiPropertyOptional({
    description: 'Your own answer, or a note on the one picked',
  })
  @IsOptional()
  @IsString()
  @MaxLength(GENERATOR_LIMITS.ANSWER_MAX)
  text?: string;
}

export class ProductHubCandidateReactionDto {
  @ApiPropertyOptional({ description: 'up (👍), down (👎) or later' })
  @IsString()
  reaction!: string;

  @ApiPropertyOptional({ description: "A 👎's reason key" })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  reason?: string;

  @ApiPropertyOptional({ description: 'A few words' })
  @IsOptional()
  @IsString()
  @MaxLength(GENERATOR_LIMITS.REACTION_NOTE_MAX)
  note?: string;
}

export class ProductHubProposalChoiceDto {
  @ApiPropertyOptional({
    description: 'apply, dismiss, make_bet, not_strategy or not_yet',
  })
  @IsString()
  @MaxLength(20)
  choice!: string;
}

export class ProductHubDraftPassDto {
  @IsInt()
  @Min(1)
  toUserId!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(GENERATOR_LIMITS.PASS_NOTE_MAX)
  note?: string;
}
