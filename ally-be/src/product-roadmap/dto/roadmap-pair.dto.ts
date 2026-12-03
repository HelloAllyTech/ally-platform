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

/** One pair on the Voting tab: two ideas to choose between. */
export class VotingPairDto {
  @ApiProperty({ description: 'Pass this to the pick or skip call.' })
  pickId!: string;
  @ApiProperty({ type: PairIdeaDto, description: 'The left card.' })
  a!: PairIdeaDto;
  @ApiProperty({ type: PairIdeaDto, description: 'The right card.' })
  b!: PairIdeaDto;
}

export class VotingPairResponseDto {
  @ApiProperty({
    type: VotingPairDto,
    nullable: true,
    description:
      'The pair to answer now: today’s first unanswered pair from the daily email, else a new one. ' +
      'Null only when fewer than two ideas are open for votes.',
  })
  pair!: VotingPairDto | null;
  @ApiProperty({
    type: [VotingPairDto],
    description:
      'The pairs to answer now, up to `count` (default 1, at most 5), first one first: the ' +
      'caller’s unanswered pairs of today in the order they were made, topped up with new ones so ' +
      'a board of several rows stays full. No idea sits in two of them. `pair` is the first.',
  })
  pairs!: VotingPairDto[];
  @ApiProperty({
    description:
      'Pairs this person has answered or skipped today (IST), for the tab’s running count.',
  })
  answeredToday!: number;
}

export type PairSkipOutcome = 'skipped' | 'unchanged';

export class PairSkipResponseDto {
  @ApiProperty() pickId!: string;
  @ApiProperty({
    enum: ['skipped', 'unchanged'],
    description:
      'skipped: recorded. unchanged: the pair was already answered or skipped, so nothing moved.',
  })
  outcome!: PairSkipOutcome;
}
