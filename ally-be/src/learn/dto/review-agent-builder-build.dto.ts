import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsObject, IsOptional } from 'class-validator';

/**
 * Roleplay Pilot phase 3: a built roleplay, for its Consistency and Safety reviewers. The fields
 * are read as given (the primary language only) and capped in code before they reach a model.
 */
export class ReviewAgentBuilderBuildDto {
  @ApiPropertyOptional({
    description:
      'The approved plan as the trainer approved it (character sheet, scenario, moments, ' +
      'temptations, states, pass criteria, opening line).',
  })
  @IsObject()
  @IsOptional()
  plan?: Record<string, any>;

  @ApiProperty({
    description:
      'The roleplay as built: title, challengeDescription, persona, roleInstruction, backstory, ' +
      'openingStatements, reminders, states, knowledgeSources, scoring, triggerWarningIds, ' +
      'guardrailsOn.',
  })
  @IsObject()
  roleplay!: Record<string, any>;

  @ApiPropertyOptional({
    description:
      'Run the Consistency reviewer too (it needs a plan). Off for a re-check after the trainer ' +
      'edited the roleplay by hand: safety only.',
    default: true,
  })
  @IsBoolean()
  @IsOptional()
  consistency?: boolean;

  @ApiPropertyOptional({
    description:
      'The saved roleplay this review is of. Given, the review is recorded on it: its blocking ' +
      'safety problems hold Publish on the server, and a review with none releases it.',
  })
  @IsInt()
  @IsOptional()
  scenarioId?: number;
}

export class AgentBuilderReviewProblemDto {
  @ApiProperty({ enum: ['consistency', 'safety'] })
  reviewer!: 'consistency' | 'safety';

  @ApiProperty({ enum: ['blocking', 'warning'] })
  severity!: 'blocking' | 'warning';

  @ApiProperty()
  field!: string;

  @ApiProperty()
  problem!: string;

  @ApiPropertyOptional()
  fix?: string;
}

export class AgentBuilderReviewResponseDto {
  @ApiProperty({ type: [AgentBuilderReviewProblemDto] })
  problems!: AgentBuilderReviewProblemDto[];

  @ApiProperty({
    description:
      'Every library trigger warning the roleplay needs (the ones already set included), as ' +
      '{id, name}. The wizard sets them on the roleplay.',
  })
  triggerWarnings!: { id: string; name: string }[];

  @ApiProperty({
    description: 'A reviewer call failed: the review is incomplete, not clean.',
  })
  incomplete!: boolean;
}
