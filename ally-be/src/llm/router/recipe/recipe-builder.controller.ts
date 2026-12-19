import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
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
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { fieldVersion } from 'src/bot-draft/working-copy/staged-fields';
import { WorkingCopyService } from 'src/bot-draft/working-copy/working-copy.service';
import { ModelRouterSettingsService } from '../model-router-settings.service';
import { KnowledgeRereadService } from './knowledge-reread.service';
import { recipeEnabled } from './recipe-switch';
import { helpersEnabled } from 'src/shelf/shelf-switch';
import { patchRecipe } from './recipe-patch';
import { RecipeViewService } from './recipe-view.service';
import { EMBEDDING_MODELS, EmbeddingModel } from './recipe.types';

export class StageRecipeDto {
  @ApiPropertyOptional({
    description:
      'The whole parts and limits (older screens): { parts: { <ref>: { model?, when?, steps? } }, bot?: { time_s?, steps? } }',
  })
  @IsOptional()
  @IsObject()
  recipe?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'FX17 F3: only what changes: { parts?: { <ref>: { model?, when?, steps? } | null }, bot?: { time_s?, steps? } | null }; null puts it back to the default',
  })
  @IsOptional()
  @IsObject()
  patch?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'The version of the staged value the edit started from',
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  version?: string;
}

export class RereadDto {
  @ApiProperty({ enum: EMBEDDING_MODELS })
  @IsIn(EMBEDDING_MODELS as unknown as string[])
  model!: EmbeddingModel;
}

/**
 * MESH3: a bot's recipe on its edit screen (each part's AI and cost block). Its members read it;
 * only its creator changes it, as MESH2's AI and costs card (the creator pays), and only its
 * creator sees amounts (FX2 D2). A change is staged in the working copy (field `recipe`) and reaches
 * people on Publish, like every other answer-shaping field. Safety parts are read-only here.
 * 404 while `MESH_RECIPE_ENABLED` is off.
 */
@ApiTags('Chatbot recipe')
@ApiBearerAuth()
@ApiSecurity('access-token')
@UseGuards(AuthGuard('jwt'))
@Controller('v1/chatbots/:chatbotId/recipe')
export class RecipeBuilderController {
  constructor(
    private readonly views: RecipeViewService,
    private readonly reread: KnowledgeRereadService,
    private readonly settings: ModelRouterSettingsService,
    private readonly dataSource: DataSource,
    private readonly access: ChatbotAccessService,
    private readonly copies: WorkingCopyService,
  ) {}

  private async isCreator(chatbotId: string, userId: number) {
    if (!recipeEnabled()) throw new NotFoundException();
    await this.access.assertCan(chatbotId, ChatbotCapability.VIEW, userId);
    const [bot] = await this.dataSource.query(
      `SELECT created_by AS "createdBy" FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    return Boolean(bot?.createdBy) && Number(bot.createdBy) === Number(userId);
  }

  private async assertCreator(chatbotId: string, userId: number) {
    if (!(await this.isCreator(chatbotId, userId))) {
      throw new ForbiddenException({
        errorCode: 'only_creator',
        message: 'Only the person who made this bot can change this.',
      });
    }
  }

  @Get()
  @ApiOperation({
    summary:
      'Each part’s model, when it runs, its steps and about how much a reply costs (amounts for the creator only)',
  })
  async view(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @CurrentUser() user: TokenUser,
  ) {
    const creator = await this.isCreator(chatbotId, Number(user.id));
    const view = await this.views.view(chatbotId, !creator);
    if (creator) return view;
    return {
      ...view,
      parts: view.parts.map((p) => ({ ...p, costPerReplyMicros: null })),
      models: view.models.map((m) => ({ ...m, costPerReplyMicros: null })),
      ...(view.helpers
        ? {
            helpers: {
              ...view.helpers,
              options: view.helpers.options.map((o) => ({
                ...o,
                costPerReplyMicros: null,
              })),
            },
          }
        : {}),
    };
  }

  @Put()
  @ApiOperation({
    summary:
      'Stage the parts and limits in the working copy (creator only); people get them on Publish',
  })
  async stage(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() body: StageRecipeDto,
    @CurrentUser() user: TokenUser,
  ) {
    await this.assertCreator(chatbotId, Number(user.id));
    if (!body.patch && !body.recipe) {
      throw new BadRequestException({
        errorCode: 'invalid_value',
        message: 'Say which parts to change.',
      });
    }
    // MESH5: helpers are added or taken away only while the helpers switch is on.
    if (body.patch?.helpers !== undefined && !helpersEnabled()) {
      throw new BadRequestException({
        errorCode: 'helpers_off',
        message: 'Helpers aren’t available yet.',
      });
    }
    // FX17 F3 (T16-1): a patch changes only the parts it names, onto what is there now (the
    // copilot's edits go through the same `patchRecipe`).
    const valueFrom = (current: unknown) =>
      body.patch
        ? patchRecipe(current, body.patch)
        : RecipeViewService.builderValue(body.recipe);
    const ctx = await this.copies.forChatbot(chatbotId);
    if (!ctx.live) {
      // Not live yet: nothing to publish, so it applies at once, as an unlaunched bot's edits do.
      const [row] = await this.dataSource.query(
        `SELECT recipe FROM chatbots WHERE id = $1`,
        [chatbotId],
      );
      const value = valueFrom(row?.recipe);
      const next = RecipeViewService.merge(row?.recipe, value);
      await this.dataSource.query(
        `UPDATE chatbots SET recipe = $2::jsonb WHERE id = $1`,
        [chatbotId, JSON.stringify(next)],
      );
      this.settings.forget(chatbotId);
      return { field: 'recipe', value, staged: false };
    }
    const current = ctx.draft.draftConfig.recipe ?? null;
    return this.copies.editField(
      ctx,
      'recipe',
      valueFrom(current),
      body.version ?? fieldVersion(current),
      undefined,
      { creatorChecked: true },
    );
  }

  @Get('reread')
  @ApiOperation({
    summary:
      'What reading the knowledge with another embedding model would cost, once (creator only)',
  })
  async estimate(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Query() query: RereadDto,
    @CurrentUser() user: TokenUser,
  ) {
    await this.assertCreator(chatbotId, Number(user.id));
    return this.reread.estimate(chatbotId, query.model);
  }

  @Post('reread')
  @ApiOperation({
    summary:
      'Re-read the knowledge with another embedding model (creator only); it answers from the current reading until done',
  })
  async start(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() body: RereadDto,
    @CurrentUser() user: TokenUser,
  ) {
    await this.assertCreator(chatbotId, Number(user.id));
    return this.reread.start(chatbotId, body.model);
  }
}
