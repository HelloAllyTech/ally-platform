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
@Controller('v1/chatbots/:chatbotId/whatsapp/message-templates')
@CallerScopedRoute()
export class MessageTemplatesController {
  constructor(private readonly templates: MessageTemplatesService) {}

  @Get()
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: "The assistant's WhatsApp message templates, with Meta's status",
  })
  list(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
  ): Promise<MessageTemplateView[]> {
    return this.templates.list(chatbotId);
  }

  @Post('sync')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Fetch every template and its status from Meta' })
  sync(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
  ): Promise<{ synced: number }> {
    return this.templates.sync(chatbotId);
  }

  @Post()
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'Create a template; with `submit`, send it to Meta for review',
    description:
      'Refused with `errorCode: template_invalid` and the `problems` by name when it breaks one of WhatsApp’s rules.',
  })
  create(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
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

  @Patch(':id')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'Change a template; one Meta knows goes back for review',
  })
  update(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateMessageTemplateDto,
  ): Promise<MessageTemplateView> {
    return this.templates.update(chatbotId, id, {
      content: body.content as Partial<TemplateContent>,
      variableMap: body.variableMap,
      submit: body.submit,
    });
  }

  @Post(':id/submit')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Send a draft to Meta for review' })
  submit(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MessageTemplateView> {
    return this.templates.submit(chatbotId, id);
  }

  @Put(':id/variables')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Which fact fills each {{n}} when it is sent' })
  setVariables(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TemplateVariableMapDto,
  ): Promise<MessageTemplateView> {
    return this.templates.setVariableMap(chatbotId, id, body.variableMap);
  }
}
