import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { CAPTURE_SOURCES } from '../capture/capture.constants';
import { FRONT_DOOR_LIMITS } from '../front-door/front-door.constants';

/** Request shapes only; the rules live in front-door.rules.ts and the service. */
export class ProductHubComposerDto {
  @ApiProperty({
    description: 'What the person typed or said into the one box',
  })
  @IsString()
  @MaxLength(FRONT_DOOR_LIMITS.WORDS_MAX * 2)
  words!: string;

  @ApiPropertyOptional({ enum: CAPTURE_SOURCES })
  @IsOptional()
  @IsIn(CAPTURE_SOURCES as unknown as string[])
  source?: string;
}

/** Chunk 10f: one message from a composer, in the chat it was sent from. */
export class ProductHubComposerTurnDto extends ProductHubComposerDto {
  @ApiPropertyOptional({
    description: 'The idea whose chat the composer sits under',
  })
  @IsOptional()
  @IsUUID()
  ideaId?: string;

  @ApiPropertyOptional({ description: 'The question the person saw waiting' })
  @IsOptional()
  @IsUUID()
  questionId?: string;
}

export class ProductHubSwitchDto {
  @ApiProperty({ enum: ['idea', 'question'] })
  @IsIn(['idea', 'question'])
  to!: string;

  @ApiProperty({ description: 'The same message, sent again' })
  @IsString()
  @MaxLength(FRONT_DOOR_LIMITS.WORDS_MAX * 2)
  words!: string;

  @ApiPropertyOptional({
    description: 'The idea the composer saved (to archive)',
  })
  @IsOptional()
  @IsUUID()
  ideaId?: string;

  @ApiPropertyOptional({ enum: CAPTURE_SOURCES })
  @IsOptional()
  @IsIn(CAPTURE_SOURCES as unknown as string[])
  source?: string;
}
