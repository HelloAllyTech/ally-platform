import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { SETUP_ROUTES } from '../setup/setup-steps';
import type { SetupRoute } from '../setup/setup-steps';

/** WA-G §2: start (or carry on with) the guided WhatsApp setup on a route. */
export class StartSetupDto {
  /** Empty to start before the route is chosen (question 1 comes first). */
  @ApiPropertyOptional({ enum: SETUP_ROUTES })
  @IsOptional()
  @IsIn(SETUP_ROUTES as unknown as string[])
  route?: SetupRoute;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  answers?: Record<string, unknown>;
}

/** Where the person is in the setup, and what they have answered, for resuming. */
export class SetupProgressDto {
  @ApiPropertyOptional({ example: 'q2' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  @Matches(/^[a-z0-9_-]+$/)
  screen?: string;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  answers?: Record<string, unknown>;
}

export class GupshupSignupDto {
  @ApiPropertyOptional({ example: 'English' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  lang?: string;
}

/** Own Meta app: the four details, as the existing manual connect takes them. */
export class SetupOwnAppDto {
  // The same rules as the manual connect (ConnectWaNumberManualDto).
  @ApiProperty()
  @IsString()
  @Matches(/^\s*\d{5,32}\s*$/)
  phoneNumberId!: string;
  @ApiProperty() @IsString() @Matches(/^\s*\d{5,32}\s*$/) wabaId!: string;
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  accessToken!: string;
  @ApiProperty()
  @IsString()
  @Matches(/^\s*[a-f0-9]{32}\s*$/i)
  appSecret!: string;
}

/** "Ask Ally to do it for me": the number, when to call, and anything else. */
export class AskAllyDto {
  @ApiProperty({ example: '+91 98765 43210' })
  @IsString()
  @Matches(/^\+?[\d\s()-]{8,24}$/)
  number!: string;

  @ApiProperty({ enum: ['morning', 'afternoon', 'evening'] })
  @IsIn(['morning', 'afternoon', 'evening'])
  callTime!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
