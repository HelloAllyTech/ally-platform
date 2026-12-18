import {
  ForbiddenException,
  applyDecorators,
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { DataSource } from 'typeorm';
import { AuthPermissions } from '../auth/decorators/auth-permissions.decorator';
import { StaffOnly } from '../auth/decorators/staff-only.decorator';
import { FeatureToggleService } from '../authorization/service/feature-toggle.service';
import { CurrentUser } from '../auth/decorators/user.decorator';
import { TokenUser } from '../auth/type/auth.types';
import { PERMISSIONS } from '../authorization/constants/permissions.constants';
import { FeatureToggleKey } from '../authorization/constants/admin-feature-toggle.constants';
import { AssistantScope } from '../chatbot/access/chatbot-role.decorator';
import type { ShelfPart } from './part-format';
import { ShelfService } from './shelf.service';

/** Ally staff (404 to anyone else) with system access, as the template screens. */
const Staff = () =>
  applyDecorators(
    StaffOnly(),
    AssistantScope('platform'),
    AuthPermissions([PERMISSIONS.SYSTEM_ACCESS]),
  );

export class NewVersionDto {
  @IsObject()
  part!: ShelfPart;

  @IsString()
  @MaxLength(300)
  changes!: string;
}

export class DecideDto {
  @IsBoolean()
  accept!: boolean;

  @IsOptional()
  @IsBoolean()
  needsClinician?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/**
 * MESH5 §2a, §2d staff shelf: official parts (seed from the templates, new versions, retire),
 * clinician sign-off (its own permission, held by nobody until Shehbaz names someone), and builders'
 * suggestions (accept into the official shelf, or decline with a note). 404 while the shelf is off.
 */
@ApiTags('Staff')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/staff/shelf')
export class ShelfAdminController {
  constructor(
    private readonly shelf: ShelfService,
    private readonly dataSource: DataSource,
    private readonly toggles: FeatureToggleService,
  ) {}

  @Get('parts')
  @Staff()
  @ApiOperation({
    summary: 'Every official part, with its status and sign-off',
  })
  async parts() {
    this.shelf.assertOn();
    return this.shelf.staffList();
  }

  @Get('parts/:partId')
  @Staff()
  @ApiOperation({ summary: 'An official part and its current body' })
  async part(@Param('partId', ParseUUIDPipe) partId: string) {
    this.shelf.assertOn();
    const row = (await this.shelf.staffList()).find((p) => p.id === partId);
    if (!row) throw new BadRequestException();
    return { row, body: await this.shelf.body(partId, row.currentVersion) };
  }

  @Post('seed')
  @Staff()
  @ApiOperation({
    summary: 'Add the template parts the shelf doesn’t hold yet',
  })
  async seed() {
    this.shelf.assertOn();
    return this.shelf.seedOfficial();
  }

  @Post('parts/:partId/version')
  @Staff()
  @ApiOperation({ summary: 'A new version of an official part' })
  async version(
    @Param('partId', ParseUUIDPipe) partId: string,
    @Body() body: NewVersionDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.shelf.assertOn();
    return this.shelf.newVersion(partId, body.part, body.changes, user.id);
  }

  @Post('parts/:partId/retire')
  @Staff()
  async retire(@Param('partId', ParseUUIDPipe) partId: string) {
    this.shelf.assertOn();
    await this.shelf.retire(partId);
    return { ok: true };
  }

  @Post('parts/:partId/sign-off')
  @Staff()
  @ApiOperation({
    summary:
      'Clinical sign-off: shown as “Clinician reviewed” with your name and the date',
  })
  async signOff(
    @Param('partId', ParseUUIDPipe) partId: string,
    @CurrentUser() user: TokenUser,
  ) {
    this.shelf.assertOn();
    // Checked here, not by the route guard: every staff assistant route stays reachable with
    // Chatbots alone (A1), and this one action needs its own permission besides.
    if (
      !(await this.toggles.hasToggle(
        user.id,
        FeatureToggleKey.SHELF_CLINICAL_SIGNOFF,
      ))
    ) {
      throw new ForbiddenException({
        errorCode: 'clinician_only',
        message: 'Only a named clinician can sign off a part.',
      });
    }
    const [row] = await this.dataSource.query(
      `SELECT coalesce(nullif(trim(name), ''), username) AS name FROM users WHERE id = $1`,
      [user.id],
    );
    return this.shelf.signOff(partId, {
      id: user.id,
      name: String(row?.name ?? user.username),
    });
  }

  @Get('suggestions')
  @Staff()
  async suggestions() {
    this.shelf.assertOn();
    return this.shelf.staffSuggestions();
  }

  @Post('suggestions/:id/decide')
  @Staff()
  async decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DecideDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.shelf.assertOn();
    if (!body.accept && !body.note?.trim()) {
      throw new BadRequestException('Say why, in a note the builder will see.');
    }
    return this.shelf.decide(
      id,
      body.accept
        ? {
            accept: true,
            needsClinician: Boolean(body.needsClinician),
            title: body.title,
          }
        : { accept: false, note: body.note!.trim() },
      user.id,
    );
  }
}
