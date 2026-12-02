import { ChecklistService } from './checklist.service';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Put,
  Post,
  Query,
  Optional,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CallerScopedRoute } from '../../auth/decorators/caller-scoped-route.decorator';
import { RequireFeatureToggle } from '../../auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from '../../authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from '../../authorization/constants/permissions.constants';
import { AssistantHomeService } from './assistant-home.service';
import { ChangeService } from './change.service';
import { SourcesService } from './sources.service';
import { HOME_LISTS, HomeListName } from './home-lists';
import { HomeListsService } from './home-lists.service';
import type { RuleChange } from './own-rules';
import {
  SaveHomeFieldDto,
  ChangePackDto,
  ChangeRuleDto,
  ChangeListDto,
  ProposeChangeDto,
  ApplyChangeDto,
  SourceUrlDto,
  CorrectFactDto,
  AddAnswerRowsDto,
  AnswerLaterDto,
  ChecklistMarkDto,
} from '../dto/assistant-home.dto';
import { TemplateService } from '../templates/template.service';
import { AnswerRowsService } from './answer-rows.service';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { ChatbotRole } from '../../chatbot/access/chatbot-role.decorator';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';
import { CostLockService } from '../../chatbot/service/cost-lock.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };
/** Quick replies keep the permissions their own screen always needed. */
const VIEW_REPLIES = {
  permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT_TEMPLATES],
};
const EDIT_REPLIES = {
  permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT_TEMPLATES],
};

/**
 * The assistant home (chunk 20d): everything an owner edits after onboarding, one field at a time.
 * Members read; editors change.
 */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
@CallerScopedRoute()
export class AssistantHomeController {
  constructor(
    private readonly home: AssistantHomeService,
    private readonly changes: ChangeService,
    private readonly sources: SourcesService,
    private readonly lists: HomeListsService,
    private readonly checklist: ChecklistService,
    private readonly answerRows: AnswerRowsService,
    private readonly templates: TemplateService,
    // Assistant book P6: the Author's cost lock on page limits (Optional for the specs).
    @Optional() private readonly access?: ChatbotAccessService,
    @Optional() private readonly costLock?: CostLockService,
  ) {}

  // Quick replies first: their own permissions, and `:list` below would match them otherwise.
  @Get(':id/home/lists/quickReplies')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW_REPLIES)
  @ApiOperation({ summary: 'Quick replies, with the list version' })
  readReplies(@Param('id', ParseUUIDPipe) id: string) {
    return this.lists.read(id, 'quickReplies');
  }

  @Patch(':id/home/lists/quickReplies')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT_REPLIES)
  @ApiOperation({
    summary: 'Add, reword, switch off, remove or reorder a quick reply',
    description:
      'Refused with 409 and the current list when the list changed since `version`.',
  })
  changeReplies(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeListDto,
  ) {
    return this.lists.change(id, 'quickReplies', dto);
  }

  @Get(':id/home/lists/:list')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'One of the home lists (page access, WhatsApp audience, team, documents), with its version',
  })
  readList(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('list', new ParseEnumPipe(HOME_LISTS)) list: HomeListName,
  ) {
    return this.lists.read(id, list);
  }

  @Patch(':id/home/lists/:list')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Add, edit or remove one entry of a home list',
    description:
      'Refused with 409 and the current list when the list changed since `version`.',
  })
  changeList(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('list', new ParseEnumPipe(HOME_LISTS)) list: HomeListName,
    @Body() dto: ChangeListDto,
  ) {
    if (list === 'quickReplies') {
      // Reached only by a path the route above doesn't match; keep its permissions.
      throw new ForbiddenException();
    }
    return this.lists.change(id, list, dto);
  }

  @Get(':id/sources')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT)
  @ApiOperation({
    summary: 'The pages it learned from, with how many details each gave',
  })
  listSources(@Param('id', ParseUUIDPipe) id: string) {
    return this.sources.list(id);
  }

  @Post(':id/sources/preview')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'How many details removing a page would take (nothing is removed)',
  })
  previewSource(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SourceUrlDto,
  ) {
    return this.sources.preview(id, dto.url);
  }

  @Post(':id/sources/remove')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Stop learning from a page: its document is detached and its details removed (Undo puts them back)',
  })
  removeSource(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SourceUrlDto,
  ) {
    return this.sources.remove(id, dto.url);
  }

  @Post(':id/sources/forget-failed')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'UX3 (U6): forget a website that could not be reached (nothing was read from it)',
  })
  forgetFailedSite(@Param('id', ParseUUIDPipe) id: string) {
    return this.sources.forgetFailedSite(id);
  }

  @Post(':id/sources/:eventId/restore')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Undo removing a page' })
  restoreSource(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ) {
    return this.sources.restore(id, eventId);
  }

  @Post(':id/changes/propose')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Change by chat: a proposed before and after (nothing is applied)',
  })
  propose(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProposeChangeDto,
  ) {
    return this.changes.propose(id, dto.request);
  }

  @Post(':id/changes/apply')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Apply a proposed change; refused as stale if a value changed since',
  })
  apply(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ApplyChangeDto) {
    return this.changes.apply(id, dto.changes);
  }

  @Post(':id/changes/:eventId/undo')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Undo a change made by chat' })
  undo(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ) {
    return this.changes.undo(id, eventId);
  }

  @Get(':id/home/numbers')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary: "The Overview's numbers over the last 7 or 30 days (default 30)",
  })
  numbers(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('days') days?: string,
  ) {
    return this.home.numbers(id, days === '7' ? 7 : 30);
  }

  @Get(':id/how-it-works')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Everything the assistant follows, in order, built by ally-ai from the request a run sends',
  })
  howItWorks(@Param('id', ParseUUIDPipe) id: string) {
    return this.home.howItWorks(id);
  }

  @Get(':id/history')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Every change: what, who, when, and from where (the Change panel or by hand)',
  })
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.home.history(id);
  }

  @Post(':id/history/:eventId/undo')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Undo an edit made by hand (its before comes back)',
  })
  undoEdit(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ) {
    return this.home.revertEdit(id, eventId, 'before');
  }

  @Post(':id/history/:eventId/restore')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: 'Restore what a field said after an earlier edit' })
  restoreEdit(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ) {
    return this.home.revertEdit(id, eventId, 'after');
  }

  @Get(':id/checklist')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      "UX2: the assistant's checklist, five stages, each item's state and counts, and what's next",
  })
  getChecklist(@Param('id', ParseUUIDPipe) id: string) {
    return this.checklist.get(id);
  }

  @Post(':id/checklist/mark')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'UX3: the owner copied or shared the link, or said what it learned looks right; returns the checklist',
  })
  markChecklist(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChecklistMarkDto,
  ) {
    return this.checklist.mark(id, dto.mark);
  }

  @Put(':id/answers/:key')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'UX3 (U2): answer a setup question that was skipped (written answers only)',
  })
  answerLater(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('key') key: string,
    @Body() dto: AnswerLaterDto,
  ) {
    return this.templates.answerLater(id, key, dto.answer);
  }

  @Get(':id/answers')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      "UX2: the example's questions, the owner's answers as typed, and what each became",
  })
  getAnswers(@Param('id', ParseUUIDPipe) id: string) {
    return this.checklist.answers(id);
  }

  @Post(':id/answers/:key/rows')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'UX2 (P5): an answer turned into entries of its list, checked and shown (nothing saved)',
  })
  previewAnswerRows(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('key') key: string,
  ) {
    return this.answerRows.preview(id, key);
  }

  @Post(':id/answers/:key/rows/add')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'UX2 (P5): add the entries the owner confirmed, all or none',
  })
  addAnswerRows(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('key') key: string,
    @Body() dto: AddAnswerRowsDto,
  ) {
    return this.answerRows.add(id, key, dto.rows);
  }

  @Get(':id/home')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      "The assistant's fields with their versions, safety rules and what it learned",
  })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.home.get(id);
  }

  @Patch(':id/home')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Save one field',
    description:
      'Refused with 409 and the current value when the field changed since `version`.',
  })
  async saveField(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveHomeFieldDto,
  ) {
    if (this.costLock && this.access) {
      const { roles } = await this.access.assert(id, ChatbotMemberRole.EDITOR);
      await this.costLock.assertMayChange(id, roles, [dto.field]);
    }
    return this.home.saveField(id, dto);
  }

  @Put(':id/safety-pack')
  @ChatbotRole(ChatbotMemberRole.OWNER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      "Correct the assistant's safety pack; a less strict one needs a reason and is logged",
  })
  changePack(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangePackDto,
  ) {
    return this.home.changePack(id, dto);
  }

  @Patch(':id/rules')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      "Add, edit or remove one of the owner's own rules; pack rules are fixed",
  })
  changeRule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeRuleDto,
  ) {
    return this.home.changeRule(id, {
      ...(dto as unknown as RuleChange),
      version: dto.version,
    });
  }

  @Post(':id/facts/:factId/correction')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Correct a learned detail; the correction replaces the original for the assistant',
  })
  correct(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('factId') factId: string,
    @Body() dto: CorrectFactDto,
  ) {
    return this.home.correctFact(id, factId.slice(0, 64), dto);
  }
}
