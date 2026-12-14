import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class UpdatePartnerSsoConfigDto {
  @ApiPropertyOptional({ description: 'Partner sign-on on or off' })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({
    description:
      'The full list of active public keys (SPKI PEM), at most 2. Replaces the list.',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @IsString({ each: true })
  @MaxLength(10_000, { each: true })
  publicKeys?: string[];

  @ApiPropertyOptional({
    description:
      "Partner's login-start URL for signed-out visitors (https). Null clears it.",
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(2000)
  loginStartUrl?: string | null;

  @ApiPropertyOptional({
    description: 'Create a learner account on the first sign-on',
  })
  @IsOptional()
  @IsBoolean()
  autoCreateUsers?: boolean;
}

export class PartnerSsoExchangeDto {
  @IsString()
  @MaxLength(128)
  code!: string;
}

export class PartnerSsoSubDto {
  @IsString()
  @MaxLength(255)
  sub!: string;
}

export interface PartnerSsoConfigView {
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  configured: boolean;
  enabled: boolean;
  issuer: string;
  publicKeys: {
    id: string;
    fingerprint: string;
    addedAt: string;
    pem: string;
  }[];
  loginStartUrl: string | null;
  autoCreateUsers: boolean;
  updatedAt: string | null;
  integration: {
    loginUrl: string;
    endSessionsUrl: string;
    deactivateUrl: string;
    reactivateUrl: string;
    loginAudience: string;
    apiAudience: string;
    algorithms: string[];
    loginTokenMaxAgeSeconds: number;
    courseLinkExample: string;
    mobileReturnPath: string;
  };
}
