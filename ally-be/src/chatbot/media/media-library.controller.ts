import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { ChatbotRole } from '../access/chatbot-role.decorator';
import { ChatbotMemberRole } from '../enum/chatbot.enum';
import { ChatbotAccessService } from '../service/chatbot-access.service';
import { ChatbotService } from '../service/chatbot.service';
import { MEDIA_INPUT_MAX_BYTES, MediaCheckError } from './media-check';
import { mediaRefusal, MediaLibraryService } from './media-library.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

/** The largest upload of any kind (a video before converting); each kind is checked after. */
const UPLOAD_MAX_BYTES = Math.max(...Object.values(MEDIA_INPUT_MAX_BYTES));

export class FromDocumentDto {
  @ApiProperty()
  @IsUUID()
  documentId!: string;
}

export class UpdateMediaDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  title?: string;

  @ApiPropertyOptional({
    description: '"Send this when…": required before it is offered',
  })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  sendWhen?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1024)
  caption?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Required for photos' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  altText?: string | null;

  @ApiPropertyOptional({ type: [String], description: 'Empty: all languages' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  languages?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class TryMediaDto {
  @ApiProperty({ description: 'A question that should send this file' })
  @IsString()
  @MaxLength(500)
  question!: string;
}

/**
 * The assistant's media library, "What it knows → What it can send" (MM1). Members see it; editors
 * and owners change it. Changes reach people through Publish changes on a live assistant.
 */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
@CallerScopedRoute()
export class MediaLibraryController {
  constructor(
    private readonly access: ChatbotAccessService,
    private readonly library: MediaLibraryService,
    private readonly chatbots: ChatbotService,
  ) {}

  @Get(':id/media')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({ summary: "The assistant's media library, with storage used" })
  async list(@Param('id', ParseUUIDPipe) id: string) {
    await this.access.assert(id);
    return this.library.list(id);
  }

  @Post(':id/media')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Add a photo, video, recording or PDF',
    description:
      'Checked by its bytes and converted so it plays on every phone and sends on WhatsApp. ' +
      'Refusals return `code`, `heading` and `message` (TEXTS-MM1 §2b).',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: UPLOAD_MAX_BYTES + 1, files: 1 },
    }),
  )
  async upload(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    await this.access.assert(id, ChatbotMemberRole.EDITOR);
    if (!file) throw mediaRefusal(new MediaCheckError('empty'));
    return this.library.upload(id, file, userId());
  }

  @Get(':id/media/documents')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: "The assistant's own documents, to choose a PDF from",
  })
  async documents(@Param('id', ParseUUIDPipe) id: string) {
    await this.access.assert(id, ChatbotMemberRole.EDITOR);
    return this.library.documents(id);
  }

  @Post(':id/media/from-document')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: "Add one of the assistant's own PDFs" })
  async fromDocument(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FromDocumentDto,
  ) {
    await this.access.assert(id, ChatbotMemberRole.EDITOR);
    return this.library.fromDocument(id, dto.documentId, userId());
  }

  @Patch(':id/media/:mediaId')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      "Change a file's title, line, caption, description, languages or switch",
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Body() dto: UpdateMediaDto,
  ) {
    await this.access.assert(id, ChatbotMemberRole.EDITOR);
    return this.library.update(id, mediaId, dto);
  }

  @Delete(':id/media/:mediaId')
  @HttpCode(204)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Remove a file',
    description:
      'On a live assistant it is removed when changes are published, and can be restored until then.',
  })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
  ) {
    await this.access.assert(id, ChatbotMemberRole.EDITOR);
    await this.library.remove(id, mediaId);
  }

  @Post(':id/media/:mediaId/restore')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Undo removing a file (until changes are published)',
  })
  async restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
  ) {
    await this.access.assert(id, ChatbotMemberRole.EDITOR);
    return this.library.restore(id, mediaId);
  }

  @Get(':id/media/:mediaId/links')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary: "A file's short-lived signed links (to preview it)",
  })
  async links(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
  ) {
    await this.access.assert(id);
    return this.library.links(await this.library.get(id, mediaId), 15 * 60);
  }

  @Post(':id/media/:mediaId/try')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Try it: ask a question and see whether this file is attached',
    description:
      "One Try it run (the assistant's normal cost), with the library's unpublished changes.",
  })
  async tryIt(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Body() dto: TryMediaDto,
  ) {
    await this.access.assert(id, ChatbotMemberRole.EDITOR);
    const item = await this.library.get(id, mediaId);
    const question = dto.question.trim();
    if (!question) throw new BadRequestException('Ask a question');
    // Whether the answer carries the file, so the age check doesn't come first.
    const result = await this.chatbots.test(
      id,
      { message: question } as never,
      undefined,
      { skipAgeCheck: true },
    );
    const attached = result.media?.id === item.id;
    return {
      attached,
      title: item.title,
      other: !attached && result.media ? result.media.title : null,
      reply: result.reply,
    };
  }
}

const userId = (): number | null => {
  const id = Number(ExecutionManager.getUserId() ?? 0);
  return id || null;
};
