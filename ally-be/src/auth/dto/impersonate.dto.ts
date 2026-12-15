import { IsString, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ImpersonateDto {
  @ApiProperty({
    description: 'Email for authentication',
    example: 'john_doe@gmail.com',
  })
  @IsString()
  @IsNotEmpty()
  email!: string;

  @ApiProperty({
    description:
      'Organisation of the account, needed when the email has accounts in several',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  tenantId?: string;
}
