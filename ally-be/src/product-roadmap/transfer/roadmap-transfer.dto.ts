import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, Min, ValidateIf } from 'class-validator';

/** `{ kind: 'handover', toUserId }` or `{ kind: 'claim' }`. */
export class RequestRoadmapTransferDto {
  @ApiProperty({
    enum: ['handover', 'claim'],
    description:
      'handover: give it to toUserId, who accepts. claim: take it yourself; its current holder accepts (a card nobody builds is yours at once).',
  })
  @IsIn(['handover', 'claim'])
  kind!: 'handover' | 'claim';

  @ApiPropertyOptional({
    description: 'Who to hand it to (Idea role and up). Handover only.',
  })
  @ValidateIf((o: RequestRoadmapTransferDto) => o.kind === 'handover')
  @IsInt()
  @Min(1)
  toUserId?: number;
}
