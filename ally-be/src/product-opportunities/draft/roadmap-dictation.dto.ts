import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class RoadmapDictationDto {
  @ApiProperty({ description: 'Clip length in ms, as recorded (max 120000)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationMs!: number;

  @ApiPropertyOptional({
    description: 'The draft or idea the mic is on; its spend is charged there',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  code?: string;
}
