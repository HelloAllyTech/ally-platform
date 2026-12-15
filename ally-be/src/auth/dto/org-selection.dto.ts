import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** One organisation a person can sign in to (docs/multi-org-login.md). */
export class OrgChoiceDto {
  @ApiProperty({ example: '3a8de986-b389-45bb-8930-211c3a6cd2c0' })
  tenantId!: string;

  @ApiProperty({ example: 'Bright Path Counseling' })
  name!: string;

  @ApiProperty({ example: 'brightpath-counseling' })
  code!: string;
}

/**
 * Sign-in proved the email, and it has accounts in more than one organisation.
 * The client shows `organisations` and sends the choice with `selectionToken`
 * to `POST /v2/auth/select-organisation`.
 */
export class OrgSelectionRequiredDto {
  @ApiProperty({ example: true })
  requiresOrgSelection!: true;

  @ApiProperty({ description: 'Single-use, valid for 5 minutes' })
  selectionToken!: string;

  @ApiProperty({ type: [OrgChoiceDto] })
  organisations!: OrgChoiceDto[];
}

export class SelectOrganisationDto {
  @ApiProperty({ description: 'From the sign-in answer' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  selectionToken!: string;

  @ApiProperty({ description: 'One of the organisations offered' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  tenantId!: string;
}
