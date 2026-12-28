import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsUUID,
} from 'class-validator';

export class IntegrityReviewProgressQueryDto {
  @ApiProperty()
  @IsUUID()
  tenantId!: string;
}

export class IntegrityReviewBackfillDto extends IntegrityReviewProgressQueryDto {
  @ApiProperty({ type: [Number], description: 'Roleplay (scenario) ids' })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  scenarioIds!: number[];

  @ApiProperty({ required: false, description: 'Also redo reviewed sessions' })
  @IsOptional()
  @IsBoolean()
  recheck?: boolean;
}
