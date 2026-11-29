import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { PlatformAdminOnly } from 'src/auth/decorators/platform-admin-only.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { KbBookPurgeService } from '../book/kb-book-purge.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

export class BookPurgeDto {
  /** Never under the 7-day Undo window. */
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? value : Number(value)))
  @IsInt()
  @Min(7)
  @Max(365)
  retentionDays?: number;

  /** One assistant's documents only. */
  @IsOptional()
  @IsUUID()
  chatbotId?: string;
}

/**
 * The purge of retired knowledge (plan P9): staff only, no screen. It also runs daily on its own
 * (`KbBookPurgeService.scheduled`, off with KB_BOOK_PURGE=off). The GET is the dry run.
 */
@ApiTags('Knowledge book migration')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/support/knowledge-book-purge')
export class KbBookPurgeController {
  constructor(private readonly purge: KbBookPurgeService) {}

  @Get()
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Staff: dry run of the purge of retired knowledge (counts only, writes nothing)',
  })
  dryRun(@Query() query: BookPurgeDto) {
    return this.purge.run({ ...query, dryRun: true });
  }

  @Post('run')
  @HttpCode(200)
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Staff: delete retired vectors and old chunk rows past the Undo window (never live or staged)',
  })
  run(@Body() body: BookPurgeDto) {
    return this.purge.run({ ...body, dryRun: false });
  }
}
