import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiPropertyOptional,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import {
  AssistantScope,
  ChatbotRole,
} from '../../chatbot/access/chatbot-role.decorator';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { draftView } from '../service/bot-draft-view';
import { BotDraftService } from '../service/bot-draft.service';
import { answersOf } from './template-answers';
import { SetupAnswersService } from './setup-answers.service';
import { TemplateService } from './template.service';
import { PlanService } from './plan.service';
import { LibraryTemplateService } from './library-template.service';
import { libraryVersionOf } from './start-template';
import { WorkingCopyService } from '../working-copy/working-copy.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

export class PutBackDto {
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  blocks!: string[];

  /** Undo: the values a put back replaced, as it returned them. */
  @IsOptional()
  @IsObject()
  values?: Record<string, never>;
}

export class InstallTemplateDto {
  @ApiPropertyOptional({
    description:
      'Setup answers by question key: text, true/false, or the choices ticked. Left out is skipped.',
  })
  @IsOptional()
  @IsObject()
  answers?: Record<string, unknown>;
}

export class DraftTemplateDto extends InstallTemplateDto {
  @ApiPropertyOptional({ example: 'helpline' })
  @IsString()
  @MaxLength(40)
  template!: string;
}

export class TemplateChoiceDto {
  @ApiPropertyOptional({ example: 'food_bank' })
  @IsString()
  @MaxLength(40)
  template!: string;
}

/** Use-case templates (Agents v2, T1): the catalogue, and one-click install in setup or Tools. */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1')
@CallerScopedRoute()
export class TemplateController {
  constructor(
    private readonly templates: TemplateService,
    private readonly drafts: BotDraftService,
    private readonly setupAnswers: SetupAnswersService,
    private readonly plans: PlanService,
    private readonly library: LibraryTemplateService,
    private readonly workingCopy: WorkingCopyService,
  ) {}

  @Get('chatbots/:id/outline')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      "Here's what I'll do: what the template added, how it behaves, what it aims for",
  })
  plan(@Param('id', ParseUUIDPipe) id: string) {
    return this.plans.plan(id);
  }

  @Get('chatbots/:id/put-back')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary: 'What differs from the template it was made from, block by block',
  })
  putBackOptions(@Param('id', ParseUUIDPipe) id: string) {
    return this.plans.putBackOptions(id);
  }

  @Post('chatbots/:id/put-back')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Put chosen blocks back to the template (or, with values, undo a put back). Setup answers are never put back.',
  })
  putBack(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PutBackDto) {
    return this.plans.putBack(id, dto.blocks, dto.values);
  }

  @Get('chatbots/:id/templates')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary: 'The use-case templates, for organisations then businesses',
    description:
      'The suggested one first in its group, and which of each template’s lists the assistant already has.',
  })
  catalogue(@Param('id', ParseUUIDPipe) id: string) {
    return this.templates.catalogueFor(id);
  }

  @Get('chatbots/:id/templates/origin')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Which template an assistant was set up from, and its examples still to replace',
  })
  async origin(@Param('id', ParseUUIDPipe) id: string) {
    return this.templates.originView(id);
  }

  @Post('chatbots/:id/templates/:templateId')
  @ChatbotRole(ChatbotMemberRole.OWNER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Add from a template',
    description:
      'Adds the template’s lists, what the assistant may do with each, their lines and its checkup questions, in one go. Lists the assistant already has are named and left as they are; the safety pack only ever gets stricter. Never publishes.',
  })
  install(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('templateId') templateId: string,
    @Body() dto: InstallTemplateDto,
  ) {
    return this.templates.installOnAssistant(
      id,
      templateId,
      answersOf(dto.answers),
    );
  }

  // Not under bot-drafts/: that path's `:id` route would take it. Part of creating an assistant.
  @Get('assistant-templates')
  @AssistantScope('create')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'The use-case templates, before a setup starts' })
  draftCatalogue() {
    return this.templates.catalogue();
  }

  // FIX-14DEC (UI4): "What you get" on a template card, before the bot is made. Reads only.
  @Get('assistant-templates/:templateId/outline')
  @AssistantScope('create')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      "What you get: a template's lists, rules, checkups, pack, aims and setup questions",
  })
  templateOutline(@Param('templateId') templateId: string) {
    return this.plans.planForTemplate(templateId);
  }

  // UX2: read first, then ask only what's missing. Saves nothing.
  @Post('bot-drafts/:id/use-case/answers')
  @HttpCode(HttpStatus.OK)
  @AssistantScope('service')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'A template’s setup questions, answered from what was read',
    description:
      'For each setup question the website and documents answer: the value and where it came from. Questions left out are for the owner. Saves nothing; any failure returns no answers.',
  })
  async answersFromSources(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TemplateChoiceDto,
  ) {
    const draft = await this.drafts.get(id);
    return this.setupAnswers.answers(draft, dto.template);
  }

  // TF1: its own path. It shared `bot-drafts/:id/template` with the library templates (Create's
  // older starting points), whose route is registered first, so this one was never reached.
  @Post('bot-drafts/:id/use-case')
  @AssistantScope('service')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Start from a template, during setup',
    description:
      'Applies the template to the draft: its purpose, safety pack (only when stricter), instructions, lists, checkup questions and the owner’s answers. Never publishes.',
  })
  async installOnDraft(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DraftTemplateDto,
  ) {
    const draft = await this.drafts.get(id);
    // FX17 B4 (T16-3, T17-9): a new, empty bot starts from the library template built on the
    // card's use case (its greeting, rules, documents and `aboutChildren`), the same one "More
    // starting points" installs. A bot with content already, or a use case with no library version,
    // takes the use case alone: the library's greeting and documents are for an empty bot.
    const library = libraryVersionOf(dto.template);
    if (library && (await this.library.isBlank(draft))) {
      const ctx = await this.workingCopy.forDraft(id, ChatbotMemberRole.OWNER);
      const applied = await this.library.apply(
        ctx,
        library.id,
        answersOf(dto.answers),
      );
      return {
        result: applied.install,
        draft: draftView(applied.draft),
        library: applied.template,
      };
    }
    const { result, draft: saved } = await this.templates.installOnDraft(
      draft,
      dto.template,
      answersOf(dto.answers),
    );
    return { result, draft: draftView(saved) };
  }
}
