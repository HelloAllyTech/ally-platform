import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ConfirmedAction } from 'src/common/confirmed-action/confirmed-action';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { PlatformAdminOnly } from 'src/auth/decorators/platform-admin-only.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { KbBookMigrationService } from '../book/kb-book-migration.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

export class BookMigrationSelectionDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID(undefined, { each: true })
  chatbotIds?: string[];

  /** Every assistant not on the book yet; must be said, never implied by an empty list. */
  @IsOptional()
  @IsBoolean()
  all?: boolean;

  /** Live assistants too (their answers may shift a little). */
  @IsOptional()
  @IsBoolean()
  includeLive?: boolean;
}

export class BookMigrationRunDto extends BookMigrationSelectionDto {
  /** FX17 A: the dry run's count and token. */
  @IsOptional()
  @IsInt()
  @Min(0)
  confirm?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  confirmToken?: string;

  /** Seed decision notes after each assistant (default true). */
  @IsOptional()
  @IsBoolean()
  seedNotes?: boolean;
}

/** FX17 A: seeding notes names its bots and repeats their number. */
export class BookMigrationSeedNotesDto extends BookMigrationSelectionDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  confirm?: number;
}

export class BookMigrationRollbackDto {
  /** Roll back even though people changed the book since the migration. */
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

export class BookMigrationSizeQuery {
  /** Comma-separated assistant ids; none means all. */
  @IsOptional()
  ids?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeLive?: boolean;

  /** The dry run: cut every document again in memory (still read only), as a GET. */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  exact?: boolean;
}

/**
 * The one-off move of existing assistants onto the knowledge book (plan P7, story X1): staff only,
 * no screen. Platform admins call these routes directly (see
 * `plans/assistant-book/p7-migration.md` for the order: size, dry run, run, status, rollback).
 * Outside `v1/chatbots/:id` because staff are not members of the assistants they migrate.
 */
@ApiTags('Knowledge book migration')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/support/knowledge-book-migration')
export class KbBookMigrationController {
  constructor(private readonly migration: KbBookMigrationService) {}

  @Get()
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary: 'Staff: size the book migration from current passages (read only)',
  })
  size(@Query() query: BookMigrationSizeQuery) {
    const ids = (query.ids ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.some((id) => !UUID.test(id))) {
      throw new BadRequestException('ids must be good bot ids (uuids).');
    }
    return this.migration.plan(
      {
        chatbotIds: ids,
        all: !ids.length,
        includeLive: query.includeLive === true,
      },
      query.exact === true,
    );
  }

  @Post('dry-run')
  @HttpCode(200)
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Staff: dry-run the book migration (cut again in memory; no writes, no model)',
  })
  dryRun(@Body() body: BookMigrationSelectionDto) {
    return this.migration.plan(body, true);
  }

  @Post('run')
  @HttpCode(202)
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: "Staff: run the book migration in the background, at Ally's cost",
  })
  @ConfirmedAction('book.migrate')
  run(@Body() body: BookMigrationRunDto, @CurrentUser() user: TokenUser) {
    return this.migration.start(body, Number(user.id), {
      seedNotes: body.seedNotes,
      confirm: body,
    });
  }

  @Post('seed-notes')
  @HttpCode(200)
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Staff: seed decision notes for existing assistants (once each)',
  })
  @ConfirmedAction('book.seed-notes')
  seedNotes(@Body() body: BookMigrationSeedNotesDto) {
    return this.migration.seedNotesFor(body, body);
  }

  @Get('jobs')
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({ summary: 'Staff: every assistant the migration has touched' })
  list() {
    return this.migration.list();
  }

  @Get(':chatbotId')
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({ summary: "Staff: one assistant's migration status" })
  status(@Param('chatbotId', ParseUUIDPipe) chatbotId: string) {
    return this.migration.status(chatbotId);
  }

  @Post(':chatbotId/rollback')
  @HttpCode(200)
  @PlatformAdminOnly()
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Staff: move a migrated assistant back from the knowledge book',
  })
  rollback(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() body: BookMigrationRollbackDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.migration.rollback(
      chatbotId,
      Number(user.id),
      body?.force === true,
    );
  }
}
