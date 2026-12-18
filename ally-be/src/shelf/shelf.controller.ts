import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { DataSource } from 'typeorm';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import { Chatbot } from 'src/chatbot/entity/chatbot.entity';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { sessionsEnabled } from 'src/chatbot/safety/switches';
import { SHELF_PART_KINDS, type ShelfPartKind } from './part-format';
import type { ClashChoice } from './pending-parts';
import { ShelfService, type SaveRef } from './shelf.service';
import { ShelfAddService } from './shelf-add.service';
import { helpersEnabled } from './shelf-switch';

export class AddPartDto {
  @IsOptional()
  @IsArray()
  choices?: ClashChoice[];

  /** An official exact answer's answers, by question. */
  @IsOptional()
  @IsObject()
  answers?: Record<string, string>;
}

export class SavePartDto {
  @IsIn(['list', 'steps', 'rule', 'exact_answers'])
  kind!: SaveRef['kind'];

  @IsOptional()
  @IsString()
  @MaxLength(40)
  key?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  title?: string;
}

/**
 * MESH5 §2a builders' shelf: what this bot can add, a part's card (with clashes), adding it, taking
 * a waiting one back out, "Save this part" and "Suggest to Ally". 404 while the shelf is off.
 * Seeing needs VIEW; changing the bot needs BUILD.
 */
@ApiTags('Good bots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@UseGuards(AuthGuard('jwt'))
@Controller('v1/chatbots/:chatbotId/shelf')
export class ShelfController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: ChatbotAccessService,
    private readonly shelf: ShelfService,
    private readonly adder: ShelfAddService,
  ) {}

  private async bot(
    chatbotId: string,
    userId: number,
    can: ChatbotCapability,
  ): Promise<Chatbot> {
    this.shelf.assertOn();
    await this.access.assertCan(chatbotId, can, userId);
    const bot = await this.dataSource
      .getRepository(Chatbot)
      .findOne({ where: { id: chatbotId } });
    if (!bot) throw new NotFoundException();
    return bot;
  }

  @Get()
  @ApiOperation({
    summary: 'The shelf for this bot, its waiting parts and updates',
  })
  async list(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @CurrentUser() user: TokenUser,
    @Query('kind') kind?: string,
  ) {
    const bot = await this.bot(chatbotId, user.id, ChatbotCapability.VIEW);
    const kinds = (SHELF_PART_KINDS as readonly string[]).includes(kind ?? '')
      ? [kind as ShelfPartKind]
      : undefined;
    const parts = await this.shelf.shelfFor(bot, {
      kinds:
        kinds?.filter((k) => k !== 'helper' || helpersEnabled()) ??
        SHELF_PART_KINDS.filter((k) => k !== 'helper' || helpersEnabled()),
      sessions: sessionsEnabled(),
    });
    return {
      parts,
      updates: await this.shelf.updatesFor(chatbotId),
      waiting: await this.adder.waiting(chatbotId),
      suggestions: await this.shelf.suggestionsOf(bot.createdBy),
    };
  }

  @Get('parts/:partId')
  @ApiOperation({ summary: 'A part’s card: what it adds and what clashes' })
  async preview(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Param('partId', ParseUUIDPipe) partId: string,
    @CurrentUser() user: TokenUser,
  ) {
    await this.bot(chatbotId, user.id, ChatbotCapability.BUILD);
    return this.adder.preview(chatbotId, partId);
  }

  @Post('parts/:partId/add')
  @ApiOperation({
    summary:
      'Add a part: waits for Publish on a live bot, written at once on a draft. Clashes come back unresolved',
  })
  async add(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Param('partId', ParseUUIDPipe) partId: string,
    @Body() body: AddPartDto,
    @CurrentUser() user: TokenUser,
  ) {
    await this.bot(chatbotId, user.id, ChatbotCapability.BUILD);
    return this.adder.add(
      chatbotId,
      partId,
      user.id,
      body.choices ?? [],
      body.answers ?? {},
    );
  }

  @Delete('waiting/:index')
  @ApiOperation({ summary: 'Take a waiting part back out before Publish' })
  async removeWaiting(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Param('index', ParseIntPipe) index: number,
    @CurrentUser() user: TokenUser,
  ) {
    await this.bot(chatbotId, user.id, ChatbotCapability.BUILD);
    await this.adder.removeWaiting(chatbotId, index);
    return { ok: true };
  }

  @Get('savable')
  @ApiOperation({
    summary: 'The parts of this bot that can be saved to Your parts',
  })
  async savable(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @CurrentUser() user: TokenUser,
  ) {
    const bot = await this.bot(chatbotId, user.id, ChatbotCapability.BUILD);
    return this.shelf.savable(bot);
  }

  @Post('save')
  @ApiOperation({ summary: 'Save this part to Your parts (stripped)' })
  async save(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() body: SavePartDto,
    @CurrentUser() user: TokenUser,
  ) {
    const bot = await this.bot(chatbotId, user.id, ChatbotCapability.BUILD);
    const ref = (
      body.kind === 'list' || body.kind === 'rule'
        ? { kind: body.kind, key: String(body.key ?? '') }
        : { kind: body.kind }
    ) as SaveRef;
    return this.shelf.saveFromBot(bot, ref, user.id, body.title);
  }

  @Post('parts/:partId/suggest')
  @ApiOperation({
    summary: 'Suggest one of your parts to Ally (a stripped copy, staff only)',
  })
  async suggest(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Param('partId', ParseUUIDPipe) partId: string,
    @CurrentUser() user: TokenUser,
  ) {
    const bot = await this.bot(chatbotId, user.id, ChatbotCapability.BUILD);
    return this.shelf.suggest(partId, bot, user.id);
  }
}
