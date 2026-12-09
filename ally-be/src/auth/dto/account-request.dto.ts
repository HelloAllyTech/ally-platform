import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ACCOUNT_REQUEST } from '../constants/account-request.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** A request for a Good Bots account, from the sign-in card of a signed-out visitor. */
export class AccountRequestDto {
  @ApiProperty({ example: 'Asha Rao' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(ACCOUNT_REQUEST.MAX.NAME)
  name!: string;

  @ApiProperty({ example: 'asha@example.org' })
  @Transform(trim)
  @IsEmail()
  @MaxLength(ACCOUNT_REQUEST.MAX.EMAIL)
  email!: string;

  @ApiProperty({ example: 'Sunrise Parents’ Circle' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(ACCOUNT_REQUEST.MAX.ORGANISATION)
  organisation!: string;

  @ApiProperty({ example: 'Programme manager' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(ACCOUNT_REQUEST.MAX.JOB_TITLE)
  jobTitle!: string;

  @ApiProperty({ required: false, example: 'sunriseparents.org' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(ACCOUNT_REQUEST.MAX.WEBSITE)
  website?: string;

  @ApiProperty({ required: false, example: '+91 98200 00000' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(ACCOUNT_REQUEST.MAX.PHONE)
  phone?: string;

  @ApiProperty({
    required: false,
    description: 'What they would like their good bot to do, in their words',
  })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(ACCOUNT_REQUEST.MAX.ABOUT)
  about?: string;

  @ApiProperty({
    required: false,
    description: 'The template they were looking at when they asked',
  })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(ACCOUNT_REQUEST.MAX.INTEREST)
  interest?: string;

  @ApiProperty({
    required: false,
    description: 'A honeypot. The form hides it; leave it empty.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(ACCOUNT_REQUEST.MAX.TRAP)
  nickname?: string;
}

export class AccountRequestReceivedDto {
  @ApiProperty({ example: true })
  received!: boolean;
}
