import { Controller, Get, Query } from '@nestjs/common';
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
import { AssistantScope } from '../../chatbot/access/chatbot-role.decorator';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';
import { ChecklistService } from './checklist.service';
import { checklistSummary, ChecklistSummary } from './checklist';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** One list page of cards at most; the screen asks for the cards it shows. */
const MAX = 50;

/**
 * UX3 (U12, U14): the Assistants list card says where each assistant stands, the same as its home
 * ("Not on yet · 3 of 13 done") and names a problem when there is one. One call for the cards on
 * screen; an assistant the caller can't see is left out, never an error.
 */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/assistant-checklists')
@CallerScopedRoute()
export class ChecklistSummaryController {
  constructor(
    private readonly checklist: ChecklistService,
    private readonly access: ChatbotAccessService,
  ) {}

  @Get()
  // The bots come from the query; each is checked for the caller's role (VIEWER) below.
  @AssistantScope('service')
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'UX3: each listed assistant’s checklist count, what’s next and its first problem',
  })
  async summaries(@Query('ids') ids = ''): Promise<ChecklistSummary[]> {
    const wanted = [
      ...new Set(
        ids
          .split(',')
          .map((id) => id.trim())
          .filter((id) => UUID.test(id)),
      ),
    ].slice(0, MAX);
    const out: ChecklistSummary[] = [];
    // A few at a time: each checklist is a handful of small reads.
    for (let i = 0; i < wanted.length; i += 5) {
      const batch = await Promise.all(
        wanted.slice(i, i + 5).map(async (id) => {
          try {
            await this.access.assert(id, ChatbotMemberRole.VIEWER);
            return { id, ...checklistSummary(await this.checklist.get(id)) };
          } catch {
            return null;
          }
        }),
      );
      out.push(...batch.filter((s): s is ChecklistSummary => s !== null));
    }
    return out;
  }
}
