import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
  ContactImportDto,
  ContactImportPreviewDto,
  ContactListQueryDto,
  RecordConsentDto,
  UpdateContactDto,
} from '../dto/contacts.dto';
import { ContactsService } from './contacts.service';

const userId = (): number | undefined =>
  Number(ExecutionManager.getUserId() ?? 0) || undefined;

/**
 * WA-B §2: an assistant's contacts (Channels → WhatsApp → Contacts): names, tags, custom fields,
 * the opt-in ledger and CSV import. Viewers read; editors change, record consent and import.
 */
@ApiTags('WhatsApp contacts')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots/:chatbotId/whatsapp/contacts')
@CallerScopedRoute()
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get()
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary:
      'Contacts, filtered by search, tags, a list’s entries, last chat or opt-in',
  })
  list(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Query() query: ContactListQueryDto,
  ) {
    return this.contacts.list(chatbotId, {
      search: query.search,
      tags: query.tags,
      optedInFor: query.optedInFor,
      lastChatWithinDays: query.lastChatWithinDays,
      ...(query.list
        ? {
            listEntries: {
              collectionKey: query.list,
              statuses: query.statuses,
              startsOn: query.startsOn,
            },
          }
        : {}),
      limit: query.limit,
      offset: query.offset,
    });
  }

  @Get('tags')
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Every tag in use, with its count' })
  tags(@Param('chatbotId', ParseUUIDPipe) chatbotId: string) {
    return this.contacts.tags(chatbotId);
  }

  @Post('import/preview')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary:
      'Read a contacts CSV with a column mapping: the rows and each bad row',
  })
  preview(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() body: ContactImportPreviewDto,
  ) {
    return this.contacts.importPreview(chatbotId, body);
  }

  @Post('import')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'Import contacts, with the owner’s statement of how they agreed',
    description:
      'Refused without a statement (`statement_required`) or purposes. A number that opted out stays opted out.',
  })
  import(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() body: ContactImportDto,
  ) {
    return this.contacts.importContacts(chatbotId, body, userId());
  }

  @Get(':contactId')
  @ChatbotRole(ChatbotMemberRole.VIEWER, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'One contact, with fields and the consent history' })
  get(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
  ) {
    return this.contacts.get(chatbotId, contactId);
  }

  @Patch(':contactId')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({ summary: 'Change a contact’s name, tags or fields' })
  update(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
    @Body() body: UpdateContactDto,
  ) {
    return this.contacts.update(chatbotId, contactId, body);
  }

  @Post(':contactId/consents')
  @ChatbotRole(ChatbotMemberRole.EDITOR, 'chatbotId')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary:
      'Record that a person agreed (a form, a call, a chat) or asked to stop',
  })
  recordConsent(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
    @Body() body: RecordConsentDto,
  ) {
    return this.contacts.recordConsent(chatbotId, contactId, body, userId());
  }
}
