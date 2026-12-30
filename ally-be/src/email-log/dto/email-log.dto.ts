import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { SortOrder } from 'src/common/type/common.type';
import { EmailReasonCode, EmailStatus } from '../constants/email-log.constants';

/** A whitelist: the service maps each to a column, so no input reaches the SQL. */
export enum EmailLogSortBy {
  SENT_AT = 'sentAt',
  UPDATED_AT = 'updatedAt',
  RECIPIENT = 'recipient',
  TYPE = 'type',
  STATUS = 'status',
}

/** `?x=a,b` and `?x=a&x=b` both read as a list. */
const toList = ({ value }: { value: unknown }) =>
  value === undefined || value === ''
    ? undefined
    : (Array.isArray(value) ? value : [value]).flatMap((v) =>
        String(v).split(','),
      );

export class ListEmailLogsQueryDto {
  @ApiProperty({ required: false, default: 25, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiProperty({ required: false, default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  @ApiProperty({
    required: false,
    description: 'Part of a recipient address, a domain, or a subject',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiProperty({ required: false, enum: EmailStatus, isArray: true })
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @IsEnum(EmailStatus, { each: true })
  statuses?: EmailStatus[];

  @ApiProperty({
    required: false,
    description: 'An email type, as `types[].key` lists them',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  type?: string;

  @ApiProperty({ required: false, description: 'Sent at or after (ISO 8601)' })
  @IsOptional()
  @IsISO8601()
  dateFrom?: string;

  @ApiProperty({ required: false, description: 'Sent at or before (ISO 8601)' })
  @IsOptional()
  @IsISO8601()
  dateTo?: string;

  @ApiProperty({ required: false, enum: EmailLogSortBy, default: 'sentAt' })
  @IsOptional()
  @IsEnum(EmailLogSortBy)
  sortBy?: EmailLogSortBy;

  @ApiProperty({ required: false, enum: SortOrder, default: SortOrder.DESC })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder?: SortOrder;
}

export class EmailLogTypeDto {
  @ApiProperty()
  key!: string;

  @ApiProperty()
  label!: string;
}

export class EmailLogDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  recipient!: string;

  @ApiProperty({
    description: 'True when only the domain is kept, for privacy',
  })
  recipientMasked!: boolean;

  @ApiProperty({ nullable: true, type: String })
  subject!: string | null;

  @ApiProperty({ type: EmailLogTypeDto })
  type!: EmailLogTypeDto;

  @ApiProperty({ enum: EmailStatus })
  status!: EmailStatus;

  @ApiProperty({ enum: EmailReasonCode, nullable: true })
  reasonCode!: EmailReasonCode | null;

  @ApiProperty()
  sentAt!: Date;

  @ApiProperty({ description: 'When the latest status was reached' })
  updatedAt!: Date;
}

export class EmailLogEventDto {
  @ApiProperty({ enum: EmailStatus })
  status!: EmailStatus;

  @ApiProperty()
  occurredAt!: Date;

  @ApiProperty({ enum: EmailReasonCode, nullable: true })
  reasonCode!: EmailReasonCode | null;

  @ApiProperty({ nullable: true, type: String })
  detail!: string | null;
}

export class EmailLogDetailDto extends EmailLogDto {
  @ApiProperty({ nullable: true, type: String })
  messageId!: string | null;

  @ApiProperty({ type: EmailLogEventDto, isArray: true })
  events!: EmailLogEventDto[];
}

export class ListEmailLogsResponseDto {
  @ApiProperty({ type: EmailLogDto, isArray: true })
  data!: EmailLogDto[];

  @ApiProperty()
  total!: number;

  @ApiProperty({
    description:
      'Emails per status under the same search, type and dates, whatever `statuses` says',
  })
  counts!: Record<EmailStatus, number>;

  @ApiProperty({ type: EmailLogTypeDto, isArray: true })
  types!: EmailLogTypeDto[];

  @ApiProperty({
    description:
      'False until this environment receives delivery events: every email then stops at "sent" or "failed"',
  })
  deliveryTrackingConnected!: boolean;
}
