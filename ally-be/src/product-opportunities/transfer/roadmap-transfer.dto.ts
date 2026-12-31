import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, Min } from 'class-validator';

/** `{ kind: 'handover', toUserId }`: the holder gives it away; claiming was removed (2026-12-03). */
export class RequestRoadmapTransferDto {
  @ApiProperty({
    enum: ['handover'],
    description:
      'handover: the current holder gives it to toUserId, at once. There is no claim.',
  })
  @IsIn(['handover'])
  kind!: 'handover';

  @ApiProperty({ description: 'Who to hand it to (Idea role and up).' })
  @IsInt()
  @Min(1)
  toUserId!: number;
}
