import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

/** The card that was tapped in the daily email. */
export class PairPickDto {
  @ApiProperty({ description: 'One of the two ideas in the pair.' })
  @IsUUID()
  opportunityId!: string;
}

/** One idea as the pick page and the email show it. */
export class PairIdeaDto {
  @ApiProperty() id!: string;
  /** Stored form, `OPP-0972`. */
  @ApiProperty() code!: string;
  /** How people see it, `IDEA-0972`. */
  @ApiProperty() displayCode!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ nullable: true, type: String }) body!: string | null;
  @ApiProperty({ nullable: true, type: String }) effort!: string | null;
  @ApiProperty() productGoal!: string;
  @ApiProperty() stage!: string;
}

export type PairPickOutcome = 'recorded' | 'changed' | 'unchanged' | 'expired';

export class PairPickResponseDto {
  @ApiProperty() pickId!: string;
  @ApiProperty({
    enum: ['recorded', 'changed', 'unchanged', 'expired'],
    description:
      'recorded: first pick on this pair. changed: the other card was picked before. ' +
      'unchanged: this card was already the pick. expired: the pair is older than the pick ' +
      'window, so nothing was recorded.',
  })
  outcome!: PairPickOutcome;
  @ApiProperty({ description: 'Which pair in that day’s email, from 1.' })
  slot!: number;
  @ApiProperty({ description: 'How many pairs that day’s email had.' })
  pairsThatDay!: number;
  @ApiProperty({ description: 'IST date the email went out, YYYY-MM-DD.' })
  sentOn!: string;
  @ApiProperty({ type: PairIdeaDto, description: 'The idea that was tapped.' })
  chosen!: PairIdeaDto;
  @ApiProperty({
    type: PairIdeaDto,
    description: 'The other idea in the pair.',
  })
  other!: PairIdeaDto;
}
