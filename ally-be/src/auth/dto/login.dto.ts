import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsBoolean,
  IsNumber,
  IsOptional,
  ValidateIf,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { UserRole, AppType } from 'src/common/constants/user.constants';
import { IsAllowedRoles } from 'src/common/decorator/allowed-roles.decorator';

export class LoginDto {
  @ApiProperty({
    description: 'Username for authentication',
    example: 'john_doe',
  })
  @IsString()
  @IsNotEmpty()
  username!: string;

  @ApiProperty({
    description: 'User password',
    example: 'password123',
    minLength: 6,
  })
  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class GenerateOtpV2Dto {
  @ApiProperty({
    description: 'Email for OTP generation',
    example: 'john_doe@example.com',
  })
  @IsString()
  @IsNotEmpty()
  email!: string;

  @ApiProperty({
    description: 'Allowed roles for OTP generation',
    example: [UserRole.CLIENT, UserRole.COUNSELOR],
  })
  @IsAllowedRoles()
  allowedRoles!: UserRole[];

  @ApiProperty({
    description: 'App type for OTP generation (optional)',
    example: AppType.APP,
    enum: AppType,
    required: false,
  })
  @IsOptional()
  @ValidateIf((o) => o.appType !== undefined)
  @IsEnum(AppType)
  appType?: AppType;
}

export class VerifyOtpV2Dto {
  @ApiProperty({
    description: 'OTP for verification',
    example: '123456',
  })
  @IsString()
  @IsNotEmpty()
  otp!: string;

  @ApiProperty({
    description: 'Email for OTP verification',
    example: 'john_doe@example.com',
  })
  @IsString()
  @IsNotEmpty()
  email!: string;

  @ApiProperty({
    description: 'Allowed roles for OTP verification',
    example: [UserRole.CLIENT, UserRole.COUNSELOR],
  })
  @IsAllowedRoles()
  allowedRoles!: UserRole[];

  @ApiProperty({
    description:
      'Sign in to this organisation when the email has accounts in several (docs/multi-org-login.md)',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  tenantId?: string;

  @ApiProperty({
    description:
      'The client can show an organisation picker. Without it, an email with accounts in several organisations signs in to the one used most recently.',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  supportsOrgSelection?: boolean;
}

export class GenerateOtpV2ResponseDto {
  @ApiProperty({
    description: 'Success flag',
    example: true,
  })
  @IsBoolean()
  success!: boolean;

  @ApiProperty({
    description: 'OTP expiration time in seconds',
    example: 300,
  })
  @IsNumber()
  @IsNotEmpty()
  expiresIn!: number;
}

export class AuthenticationResponseDto {
  @ApiProperty({
    description: 'Access token',
    example: '123456',
  })
  @IsString()
  @IsNotEmpty()
  accessToken!: string;

  @ApiProperty({
    description: 'Refresh token',
    example: '123456',
  })
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;

  @ApiProperty({
    description: 'Token type',
    example: 'bearer',
  })
  @IsString()
  @IsNotEmpty()
  tokenType!: string;

  @ApiProperty({
    description: 'User',
    example: {
      id: 1,
      username: 'john_doe',
    },
  })
  user!: {
    id: number;
    username: string;
  };
}
