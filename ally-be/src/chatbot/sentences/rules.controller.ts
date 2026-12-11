import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiPropertyOptional,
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
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { ChatbotRole } from '../access/chatbot-role.decorator';
import { ChatbotMemberRole } from '../enum/chatbot.enum';
import { ChatbotAccessService } from '../service/chatbot-access.service';
import { RulesOwnerService } from './rules-owner.service';
import type { SentenceDef } from './sentence.types';
import { SentencesService } from './sentences.service';
import { planText, ruleText } from './words';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };
const EDITOR = ChatbotMemberRole.EDITOR;

export class RuleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  key?: string;

  @IsObject()
  def!: SentenceDef;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  on?: boolean;

  @ApiPropertyOptional({
    description: 'Save although two rules disagree (the owner chose).',
  })
  @IsOptional()
  @IsBoolean()
  accept?: boolean;
}

export class RuleOnDto {
  @IsBoolean()
  on!: boolean;
}

export class InstructionCheckDto {
  @IsString()
  @MaxLength(4000)
  text!: string;
}

/**
 * TE1 (phase 1, step 4): the owner's rules and instructions. Every route answers 404 while
 * `ASSISTANT_SENTENCES_ENABLED` is off. Members read, editors write; another bot's id is 404.
 */
@ApiTags('Chatbot rules')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
@CallerScopedRoute()
export class RulesController {
  constructor(
    private readonly access: ChatbotAccessService,
    private readonly sentences: SentencesService,
    private readonly owner: RulesOwnerService,
  ) {}

  @Get(':id/rules')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({ summary: "The bot's rules, in owner words" })
  async list(@Param('id', ParseUUIDPipe) id: string) {
    this.owner.assertEnabled();
    await this.access.assert(id);
    const rules = await this.sentences.list(id);
    return rules.map((r) => ({
      ...r,
      text: ruleText(r.def),
      plan: planText(r.def),
    }));
  }

  @Post(':id/rules/check')
  @HttpCode(200)
  @ChatbotRole(EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'The save checks for a rule, without saving it' })
  async check(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RuleDto) {
    this.owner.assertEnabled();
    await this.access.assert(id, EDITOR);
    return { lints: await this.sentences.check(id, dto) };
  }

  @Put(':id/rules')
  @ChatbotRole(EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Save a rule: refused when a check refuses, held when two rules disagree',
  })
  async save(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RuleDto) {
    this.owner.assertEnabled();
    await this.access.assert(id, EDITOR);
    return this.sentences.save(id, dto);
  }

  @Patch(':id/rules/:key')
  @ChatbotRole(EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Switch a rule on or off' })
  async setOn(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('key') key: string,
    @Body() dto: RuleOnDto,
  ) {
    this.owner.assertEnabled();
    await this.access.assert(id, EDITOR);
    await this.sentences.setOn(id, key, dto.on);
    return { ok: true };
  }

  @Delete(':id/rules/:key')
  @ChatbotRole(EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Remove a rule' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('key') key: string,
  ) {
    this.owner.assertEnabled();
    await this.access.assert(id, EDITOR);
    await this.sentences.remove(id, key);
    return { ok: true };
  }

  @Post(':id/instructions/check')
  @HttpCode(200)
  @ChatbotRole(EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Check an instruction (the whole bot, a list or a step): GR1 refuses what weakens safety; a rule it disagrees with wins',
  })
  async checkInstruction(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InstructionCheckDto,
  ) {
    this.owner.assertEnabled();
    const { chatbot } = await this.access.assert(id, EDITOR);
    return this.owner.checkInstruction(chatbot, dto.text);
  }

  @Get(':id/prompt')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'See the prompt: the instructions as the model gets them, Ally’s parts locked',
  })
  async prompt(@Param('id', ParseUUIDPipe) id: string) {
    this.owner.assertEnabled();
    const { chatbot } = await this.access.assert(id);
    return { sections: await this.owner.prompt(chatbot) };
  }
}
