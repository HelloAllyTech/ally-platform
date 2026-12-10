import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { CREDIT_REQUEST } from '../constants/credit-request.constants';

/** Someone on the Credits tab asking Ally for credits, in their own words. */
export class CreditRequestDto {
  @ApiProperty({
    example: '500 credits, for the Saathi helpline bot',
    description: 'How many credits, and which good bot they are for',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(CREDIT_REQUEST.MAX.MESSAGE)
  message!: string;
}

export class CreditRequestReceivedDto {
  @ApiProperty({ example: true })
  received!: boolean;
}
