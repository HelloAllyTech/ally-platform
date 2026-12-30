import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { WATCH, WATCH_KINDS, type WatchKind } from '../watch-list/watch.rules';

export class ProductHubWatchItemDto {
  @ApiProperty()
  @IsString()
  @MaxLength(WATCH.NAME_MAX)
  name!: string;

  @ApiProperty({ enum: WATCH_KINDS })
  @IsIn(WATCH_KINDS)
  kind!: WatchKind;

  @ApiPropertyOptional({ description: 'Its website' })
  @IsOptional()
  @IsString()
  @MaxLength(WATCH.URL_MAX)
  url?: string;

  @ApiPropertyOptional({ description: 'Why it is worth following' })
  @IsOptional()
  @IsString()
  @MaxLength(WATCH.WHY_MAX)
  why?: string;
}

export class ProductHubWatchLookDto {
  @ApiPropertyOptional({
    description: 'What to find out; left out, a general look',
  })
  @IsOptional()
  @IsString()
  @MaxLength(WATCH.QUESTION_MAX)
  question?: string;
}
