import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CallerScopedRoute } from 'src/auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ChatbotRole } from 'src/chatbot/access/chatbot-role.decorator';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import {
  CreateMessageTemplateDto,
  TemplateVariableMapDto,
  UpdateMessageTemplateDto,
} from '../dto/message-template.dto';
import { TemplateFieldList } from './template-fields';
import {
  MessageTemplatesService,
  MessageTemplateView,
} from './message-templates.service';
import { TemplateContent } from './template.types';

const userId = (): number | undefined =>
  Number(ExecutionManager.getUserId() ?? 0) || undefined;

/**
 * WA-B §1: an assistant's WhatsApp message templates (Channels → WhatsApp → Templates). Viewers
 * read; editors sync, create, edit and submit. Templates belong to the number's business account,
 * so assistants on one number see the same ones.
 */
@ApiTags('WhatsApp message templates')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots/:id/whatsapp/message-templates')
@CallerScopedRoute()
export class MessageTemplatesController {
  constructor(private readonly templates: MessageTemplatesService) {}

  @Get()
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: "The assistant's WhatsApp message templates, with Meta's status",
  })
  list(
    @Param('id', ParseUUIDPipe) chatbotId: string,
  ): Promise<MessageTemplateView[]> {
    return this.templates.list(chatbotId);
  }

  @Get('fields')
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary:
      "The assistant's list fields a template detail may be filled from (none for a health assistant)",
  })
  fields(
    @Param('id', ParseUUIDPipe) chatbotId: string,
  ): Promise<TemplateFieldList[]> {
    return this.templates.fields(chatbotId);
  }

  @Post('sync')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Fetch every template and its status from Meta' })
  sync(
    @Param('id', ParseUUIDPipe) chatbotId: string,
  ): Promise<{ synced: number }> {
    return this.templates.sync(chatbotId);
  }

  @Post()
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'Create a template; with `submit`, send it to Meta for review',
    description:
      'Refused with `errorCode: template_invalid` and the `problems` by name when it breaks one of WhatsApp’s rules.',
  })
  create(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Body() body: CreateMessageTemplateDto,
  ): Promise<MessageTemplateView> {
    return this.templates.create(
      chatbotId,
      {
        content: body.content as TemplateContent,
        variableMap: body.variableMap,
        submit: body.submit,
      },
      userId(),
    );
  }

  @Patch(':templateId')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'Change a template; one Meta knows goes back for review',
  })
  update(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('templateId', ParseUUIDPipe) id: string,
    @Body() body: UpdateMessageTemplateDto,
  ): Promise<MessageTemplateView> {
    return this.templates.update(chatbotId, id, {
      content: body.content as Partial<TemplateContent>,
      variableMap: body.variableMap,
      submit: body.submit,
    });
  }

  @Post(':templateId/submit')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Send a draft to Meta for review' })
  submit(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('templateId', ParseUUIDPipe) id: string,
  ): Promise<MessageTemplateView> {
    return this.templates.submit(chatbotId, id);
  }

  @Put(':templateId/variables')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'id')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Which fact fills each {{n}} when it is sent' })
  setVariables(
    @Param('id', ParseUUIDPipe) chatbotId: string,
    @Param('templateId', ParseUUIDPipe) id: string,
    @Body() body: TemplateVariableMapDto,
  ): Promise<MessageTemplateView> {
    return this.templates.setVariableMap(chatbotId, id, body.variableMap);
  }
}
