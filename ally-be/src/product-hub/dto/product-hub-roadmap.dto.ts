import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

/** Request shapes only; the rules live in opportunities.rules.ts and OpportunitiesService. */
export class ProductHubChooseLeaderDto {
  @ApiProperty({ description: 'Who leads the Opportunity (a user id)' })
  @IsInt()
  @Min(1)
  leaderUserId!: number;
}
