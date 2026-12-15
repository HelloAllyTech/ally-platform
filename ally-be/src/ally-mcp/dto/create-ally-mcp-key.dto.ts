import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ALLY_MCP_TOOLSET_IDS } from '../constants/ally-mcp.constants';

/** POST /v1/ally-mcp/keys. */
export class CreateAllyMcpKeyDto {
  @ApiPropertyOptional({ example: "Priya's laptop", maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @ApiProperty({
    enum: ALLY_MCP_TOOLSET_IDS,
    isArray: true,
    description:
      'The tool sets the key carries; each must be one you can use now',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(ALLY_MCP_TOOLSET_IDS.length)
  @IsIn(ALLY_MCP_TOOLSET_IDS, { each: true })
  toolsets!: string[];

  @ApiPropertyOptional({
    default: false,
    description:
      "With the Roleplay Lab: may also record revisions, lessons, failures and experiments in the Lab's wisdom store",
  })
  @IsOptional()
  @IsBoolean()
  labWrite?: boolean;

  @ApiPropertyOptional({
    default: false,
    description:
      'With the admin tools: may also change things (create, edit, delete) in Ally admin, not only read',
  })
  @IsOptional()
  @IsBoolean()
  adminWrite?: boolean;
}
