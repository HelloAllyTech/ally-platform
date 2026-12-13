import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** POST /v1/roleplay-lab/sessions. */
export class StartRoleplayLabSessionDto {
  @ApiProperty({ example: 'priya-exam-anxiety' })
  @IsString()
  @MaxLength(80)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  roleplayId!: string;

  @ApiPropertyOptional({
    description:
      "Language to play in. A language the roleplay doesn't speak falls back to its default.",
    example: 'en',
  })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  language?: string;
}
