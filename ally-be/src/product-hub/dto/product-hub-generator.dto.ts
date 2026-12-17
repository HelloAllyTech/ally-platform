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
