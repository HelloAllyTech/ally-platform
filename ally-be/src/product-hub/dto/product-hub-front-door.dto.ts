import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ReporterContextDto } from 'src/product-roadmap/dto/roadmap-opportunity.dto';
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

  /**
   * Chunk 10l: the screen, browser, OS and time, collected as the sidebar's "Report a bug" does.
   * Used only when the message is filed as a bug (the Hub setting `composerReportsBugs`).
   */
  @ApiPropertyOptional({ type: ReporterContextDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ReporterContextDto)
  context?: ReporterContextDto;

  /** 12-15: the question chat this was asked in, to carry it on (its first answer's `chatId`). */
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  chatId?: string;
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
