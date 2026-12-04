import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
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

/**
 * WA-G2: an organisation's own Gupshup account, as the owner types it on "Check with Gupshup"
 * (and on "Replace the Gupshup key", without the app id). The key or secret is stored encrypted
 * and never returned or logged.
 */
export class GupshupOwnCredentialDto {
  @ApiProperty({ enum: ['customer_secret', 'api_key'] })
  @IsIn(['customer_secret', 'api_key'])
  kind!: 'customer_secret' | 'api_key';

  @ApiProperty({ description: 'The API key or Customer Secret. Write-only.' })
  @IsString()
  @MinLength(6)
  @MaxLength(4096)
  value!: string;

  /** A Customer Secret's expiry date as Gupshup shows it (YYYY-MM-DD). */
  @ApiPropertyOptional({ example: '2027-02-28' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  expiresOn?: string;
}

export class GupshupOwnCheckDto extends GupshupOwnCredentialDto {
  @ApiProperty({ example: '1a2b3c4d-5e6f-4a1b-9c8d-7e6f5a4b3c2d' })
  @IsString()
  @Matches(/^\s*[A-Za-z0-9-]{8,64}\s*$/)
  appId!: string;
}

/** §3: remove one of the app's other webhooks, only with the owner's explicit yes. */
export class GupshupOwnRemoveWebhookDto {
  @ApiProperty()
  @IsString()
  @MaxLength(64)
  subscriptionId!: string;

  @ApiProperty({ description: 'Must be true: the owner said yes to this one.' })
  @IsBoolean()
  confirm!: boolean;
}

/** §3: "Connect", once the owner confirms nothing else answers this number. */
export class GupshupOwnConnectDto {
  @ApiProperty({ description: 'Must be true.' })
  @IsBoolean()
  otherSystemOff!: boolean;
}
