import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { AUTO_HOLDERS, type AutoHolder } from '../roles/hub-roles.rules';

/** Shapes only; the rules are in roles/hub-roles.service.ts. */
export class ProductHubJobHolderDto {
  @ApiProperty({ enum: ['role', 'person', 'auto'] })
  @IsIn(['role', 'person', 'auto'])
  kind!: 'role' | 'person' | 'auto';

  @ApiPropertyOptional()
  @ValidateIf((h: ProductHubJobHolderDto) => h.kind === 'role')
  @IsUUID()
  roleId?: string;

  @ApiPropertyOptional()
  @ValidateIf((h: ProductHubJobHolderDto) => h.kind === 'person')
  @IsInt()
  userId?: number;

  @ApiPropertyOptional({ enum: AUTO_HOLDERS })
  @ValidateIf((h: ProductHubJobHolderDto) => h.kind === 'auto')
  @IsIn(AUTO_HOLDERS)
  auto?: AutoHolder;
}

export class ProductHubTakeoverDto {
  @ApiProperty()
  @IsString()
  @MaxLength(80)
  job!: string;

  @ApiProperty({ type: ProductHubJobHolderDto })
  @ValidateNested()
  @Type(() => ProductHubJobHolderDto)
  holder!: ProductHubJobHolderDto;
}

export class ProductHubDeleteRoleDto {
  @ApiPropertyOptional({
    type: [ProductHubTakeoverDto],
    description: 'Who takes over each job nobody else does',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ProductHubTakeoverDto)
  takeovers?: ProductHubTakeoverDto[];
}

export class ProductHubUpdateRoleDto extends ProductHubDeleteRoleDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ type: [Number], description: 'In order: asked from the top' })
  @IsArray()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  userIds!: number[];
}

export class ProductHubCreateRoleDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ type: [Number], description: 'In order: asked from the top' })
  @IsArray()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  userIds!: number[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Jobs it does, added after whoever already does them',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  jobs?: string[];
}

export class ProductHubJobDto {
  @ApiProperty({ type: [ProductHubJobHolderDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ProductHubJobHolderDto)
  holders!: ProductHubJobHolderDto[];
}
