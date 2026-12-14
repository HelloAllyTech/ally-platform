import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class ModelRouterSettingsDto {
  @ApiProperty({
    description:
      "Whether the model router is on in this environment (MODEL_ROUTER_ENABLED). Off, every Good Bots call takes today's path and the emergency switch changes nothing.",
  })
  routerEnabled!: boolean;

  @ApiProperty({
    type: [String],
    description: 'The Good Bots jobs switched on to go through OpenRouter.',
  })
  jobsOn!: string[];

  @ApiProperty({
    description:
      'Emergency switch: every switched-on job goes straight to its vendor instead of OpenRouter. Off by default.',
  })
  sendAllDirect!: boolean;

  @ApiPropertyOptional({ nullable: true })
  updatedBy?: number | null;

  @ApiPropertyOptional({ nullable: true })
  updatedAt?: string | null;
}

export class UpdateModelRouterSettingsDto {
  @ApiProperty()
  @IsBoolean()
  sendAllDirect!: boolean;
}
