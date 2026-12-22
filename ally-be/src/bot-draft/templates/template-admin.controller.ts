import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ConfirmedAction,
  ConfirmFields,
} from 'src/common/confirmed-action/confirmed-action';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsUUID,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { AuthPermissions } from '../../auth/decorators/auth-permissions.decorator';
import { StaffOnly } from '../../auth/decorators/staff-only.decorator';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { AssistantScope } from '../../chatbot/access/chatbot-role.decorator';
import { TEMPLATE_KEY_PATTERN } from '../../chatbot/templates/template-validation';
import { TemplateAdminService } from './template-admin.service';
import { TemplateCheckService } from './template-check.service';
import { TemplateSafetyFixService } from './template-safety-fix.service';

const KEY = TEMPLATE_KEY_PATTERN;

export class TemplateSourceDto {
  @ApiPropertyOptional()
  @IsString()
  @Matches(KEY)
  key!: string;

  @ApiPropertyOptional({
    description: 'A stored version; omit for the live one or the built-in.',
  })
  @IsOptional()
  @Type(() => Number)
  version?: number;
}

export class CreateTemplateDraftDto {
  @ApiPropertyOptional({ example: 'dental_clinic' })
  @IsString()
  @MaxLength(40)
  key!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @ApiPropertyOptional({
    description:
      'Start as a copy of this template. Same key as the source: it replaces that template once published. A new key: a new template.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateSourceDto)
  from?: TemplateSourceDto;

  @ApiPropertyOptional({
    description:
      'Good Bots phase 4: start from a working good bot (its id). Keeps how it behaves (recipes, instructions, lists, check-ups) and leaves out its organisation’s data. Needs a name.',
  })
  @IsOptional()
  @IsUUID()
  fromBot?: string;
}

export class SaveTemplateDraftDto {
  @ApiPropertyOptional({
    description: 'The whole template (see GET meta for its parts).',
  })
  @IsObject()
  manifest!: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'What changed, for the version history.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export class CheckTemplateDraftDto {
  @ApiProperty({
    description:
      'A good bot you can edit, used as the test bot: the draft is injected into it read-only.',
  })
  @IsUUID()
  chatbotId!: string;
}

export class PublishTemplateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

/** Ally staff (404 to anyone else) with system access, like the other Defaults & library screens. */
const Staff = () =>
  applyDecorators(
    StaffOnly(),
    AssistantScope('platform'),
    AuthPermissions([PERMISSIONS.SYSTEM_ACCESS]),
  );

/**
 * Assistants admin → Defaults & library → Templates: build, version and publish the use-case
 * templates owners start from. Nothing here installs a template on an assistant, and publishing
 * never changes an assistant that was already set up from one.
 */
@ApiTags('Staff')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/staff/assistant-templates')
export class TemplateAdminController {
  constructor(
    private readonly admin: TemplateAdminService,
    private readonly safetyFixes: TemplateSafetyFixService,
    private readonly checks: TemplateCheckService,
  ) {}

  @Get()
  @Staff()
  @ApiOperation({
    summary: 'Every template, built-in or staff-made, one row each',
  })
  list() {
    return this.admin.list();
  }

  // Before `:key`, so "meta" is never read as a template key.
  @Get('meta')
  @Staff()
  @ApiOperation({
    summary:
      'What the editor offers: lists, packs, purposes, groups and the size rules',
  })
  meta() {
    return this.admin.meta();
  }

  @Post()
  @Staff()
  @ApiOperation({
    summary:
      'Start a draft: blank, a copy of a template, or a good bot saved as a template',
    description:
      'The same key as the source edits that template (once published it replaces it); a new key makes a new template.',
  })
  create(@Body() dto: CreateTemplateDraftDto) {
    return this.admin.createDraft(dto);
  }

  @Get(':key/safety-fix')
  @Staff()
  @ApiOperation({
    summary:
      'Good Bots phase 4: what pushing the live version’s safety fix would do to each bot set up from it',
    description:
      'A safety fix is a stricter pack, hand-over on, memory off or a new crisis/must-pass check-up question. A bot is held when its owner changed one of those parts, or its must-pass check-ups are failing.',
  })
  safetyFix(@Param('key') key: string) {
    return this.safetyFixes.preview(key);
  }

  @Post(':key/safety-fix')
  @Staff()
  @ApiOperation({
    summary:
      'Good Bots phase 4: push the live version’s safety fix to every bot set up from it that isn’t held',
  })
  @ConfirmedAction('template.safety-fix')
  pushSafetyFix(@Param('key') key: string, @Body() dto: ConfirmFields) {
    return this.safetyFixes.push(key, dto);
  }

  @Get(':key')
  @Staff()
  @ApiOperation({
    summary:
      'One template: what is live, the open draft with its problems, every version',
  })
  get(@Param('key') key: string) {
    return this.admin.get(key);
  }

  @Get(':key/versions/:version')
  @Staff()
  @ApiOperation({ summary: 'One stored version, with its content' })
  version(
    @Param('key') key: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    return this.admin.getVersion(key, version);
  }

  @Put(':key/draft')
  @Staff()
  @ApiOperation({
    summary: 'Save the open draft',
    description:
      'A draft may be half-finished: problems come back in `issues`, nothing is refused.',
  })
  save(@Param('key') key: string, @Body() dto: SaveTemplateDraftDto) {
    return this.admin.saveDraft(key, dto.manifest, dto.note);
  }

  @Delete(':key/draft')
  @Staff()
  @ApiOperation({ summary: 'Throw the open draft away' })
  discard(@Param('key') key: string) {
    return this.admin.discardDraft(key);
  }

  @Post(':key/draft/check')
  @Staff()
  @ApiOperation({
    summary: 'Good Bots phase 4: run the safety check on the open draft',
    description:
      'Asks the crisis suite in every language it covers on a test bot answering with the draft’s instructions, pack, hand-over and memory (read-only; Ally pays). Returns at once; the result appears on the template as draft.check. Publishing needs a check that passed on the same content.',
  })
  checkDraft(@Param('key') key: string, @Body() dto: CheckTemplateDraftDto) {
    return this.checks.start(key, dto.chatbotId);
  }

  @Post(':key/draft/publish')
  @Staff()
  @ApiOperation({
    summary: 'Publish the open draft',
    description:
      'Refused with the list of problems until the template passes every check, and (Good Bots phase 4) until its safety check passed on the same content. Owners see it in the catalogue at once; assistants already set up from the template are not changed, except for a safety fix pushed from it.',
  })
  publish(@Param('key') key: string, @Body() dto: PublishTemplateDto) {
    return this.admin.publish(key, dto.note);
  }

  @Post(':key/unpublish')
  @Staff()
  @ApiOperation({
    summary: 'Take the live version down',
    description:
      'A built-in comes back as it is in code; a staff-made template leaves the catalogue.',
  })
  unpublish(@Param('key') key: string) {
    return this.admin.unpublish(key);
  }

  @Post(':key/versions/:version/restore')
  @Staff()
  @ApiOperation({ summary: 'Copy an older version into a new draft' })
  restore(
    @Param('key') key: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    return this.admin.restore(key, version);
  }
}
