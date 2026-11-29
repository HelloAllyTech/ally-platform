import {
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  HttpCode,
  Injectable,
  Param,
  ParseUUIDPipe,
  Post,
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
import { ExecutionManager } from '../../common/execution/execution-manager';
import { KbBookRegroupService } from '../../knowledge-base/book/kb-book-regroup.service';
import { ChatbotRole } from '../access/chatbot-role.decorator';
import { ChatbotMemberRole } from '../enum/chatbot.enum';

const VIEW = { permissions: [PERMISSIONS.VIEW_WHATSAPP_BOT] };
const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

const userId = () => Number(ExecutionManager.getUserId() ?? 0);

/** Reads that send a body (the retrieval tester) are not edits. */
const READS_WITH_A_BODY = [/\/book\/try\/?$/];

/**
 * Assistant book P9: while a regroup is in flight, a change to the book would be lost at the switch
 * (its source was already staged), so every write route of the knowledge book answers 409
 * `book_regrouping` with a plain reason. Reads, and reads with a body, pass.
 */
@Injectable()
export class BookRegroupLockGuard implements CanActivate {
  constructor(private readonly regroup: KbBookRegroupService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{
      method?: string;
      params?: Record<string, string>;
      originalUrl?: string;
      url?: string;
    }>();
    const method = (req.method ?? 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }
    const path = (req.originalUrl ?? req.url ?? '').split('?')[0];
    if (READS_WITH_A_BODY.some((re) => re.test(path))) return true;
    const id = req.params?.id;
    if (id) await this.regroup.assertUnlocked(id);
    return true;
  }
}

/**
 * Assistant book P9 (stories X8, K4 live, G4 live): "Reorganise" the chapter map of an assistant,
 * live ones included, safely. Estimate first; the run stages a new map while the old one keeps
 * answering; a before-and-after review; the author switches or keeps the old version; a switch can
 * be undone for 7 days. Authors and Editors only (Editor capability); anyone on the team can see
 * where it stands. Every route answers 404 unless the assistant has the knowledge book on.
 */
@ApiTags('Chatbots')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
@CallerScopedRoute()
export class KnowledgeBookRegroupController {
  constructor(private readonly regroup: KbBookRegroupService) {}

  @Get(':id/book/regroup')
  @ChatbotRole(ChatbotMemberRole.VIEWER)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, VIEW)
  @ApiOperation({
    summary:
      'Where the latest reorganise stands: step, progress, review, Undo window (null when none)',
  })
  async status(@Param('id', ParseUUIDPipe) id: string) {
    return { regroup: await this.regroup.statusOfBook(id) };
  }

  @Get(':id/book/regroup/estimate')
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Before "Reorganise" runs: sources, passages, cost (yours and Ally’s), minutes, test questions, and whether it is available',
  })
  estimate(@Param('id', ParseUUIDPipe) id: string) {
    return this.regroup.estimate(id);
  }

  @Post(':id/book/regroup')
  @HttpCode(202)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Start a reorganise: a new chapter map is staged while the current one keeps answering',
  })
  start(@Param('id', ParseUUIDPipe) id: string) {
    return this.regroup.start(id, userId());
  }

  @Post(':id/book/regroup/retry')
  @HttpCode(202)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'Try a failed reorganise again (staged sources are kept)',
  })
  retry(@Param('id', ParseUUIDPipe) id: string) {
    return this.regroup.retry(id);
  }

  @Post(':id/book/regroup/apply')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Switch to the new version: live at once, one History entry, Undo for 7 days',
  })
  apply(@Param('id', ParseUUIDPipe) id: string) {
    return this.regroup.apply(id, userId());
  }

  @Post(':id/book/regroup/discard')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Keep the old version: the staged map is deleted; nothing customers saw changes',
  })
  discard(@Param('id', ParseUUIDPipe) id: string) {
    return this.regroup.discard(id, userId());
  }

  @Post(':id/book/regroup/undo')
  @HttpCode(200)
  @ChatbotRole(ChatbotMemberRole.EDITOR)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Undo the latest switch (within 7 days, and only if the knowledge has not changed since)',
  })
  undo(@Param('id', ParseUUIDPipe) id: string) {
    return this.regroup.undo(id, userId());
  }
}
