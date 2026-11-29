import {
  Body,
  Controller,
  Get,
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
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { ChatbotCan } from 'src/chatbot/access/chatbot-role.decorator';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import {
  INTERVIEW_STAGE_LABELS,
  INTERVIEW_TOPICS,
} from '../config/interview.config';
import {
  InterviewEmergencyExitDto,
  InterviewStartDto,
} from '../dto/assistant-copilot-interview.dto';
import { AssistantCopilotInterviewService } from '../service/assistant-copilot-interview.service';
import { AssistantCopilotFirstWinService } from '../service/assistant-copilot-first-win.service';
import { AssistantCopilotOrchestratorService } from '../service/assistant-copilot-orchestrator.service';

const EDIT = { permissions: [PERMISSIONS.EDIT_WHATSAPP_BOT] };

/**
 * The interview (book plan P5) on the saved copilot: its state for the screen, starting it from
 * scratch or a template, the emergency exit, "Finish for now", and the first win (B10). Same
 * gates as the copilot (D8): the Assistants toggle, the build capability (Owner, Editor), and the
 * copilot's kill switch, which reports `enabled: false` so the screen keeps today's start panel.
 */
@ApiTags('Assistant copilot')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/chatbots')
export class AssistantCopilotInterviewController {
  constructor(
    private readonly interview: AssistantCopilotInterviewService,
    private readonly firstWin: AssistantCopilotFirstWinService,
    private readonly orchestrator: AssistantCopilotOrchestratorService,
  ) {}

  @Get(':id/copilot/interview')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Where the interview stands: essentials done, the next question, the to-do list, and whether the form is open',
  })
  async state(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    const enabled = await this.orchestrator.enabled();
    if (!enabled)
      return { enabled, state: null, stages: INTERVIEW_STAGE_LABELS };
    return {
      enabled,
      state: await this.interview.state(id, user.id),
      stages: INTERVIEW_STAGE_LABELS,
      topics: INTERVIEW_TOPICS.map((t) => ({
        id: t.id,
        stage: t.stage,
        label: t.label,
        answerStyle: t.answerStyle,
        dontKnow: t.dontKnow,
      })),
    };
  }

  @Post(':id/copilot/interview/start')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Start (or resume) the interview: scratch runs it in full; template asks only what the template leaves open',
  })
  async start(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InterviewStartDto,
    @CurrentUser() user: TokenUser,
  ) {
    const enabled = await this.orchestrator.enabled();
    if (!enabled) return { enabled, state: null };
    return {
      enabled,
      state: await this.interview.start(id, user.id, dto.mode),
    };
  }

  @Post(':id/copilot/interview/emergency-exit')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Open the form early because the copilot could not answer or credits are out; the answers so far stay',
  })
  async emergencyExit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InterviewEmergencyExitDto,
    @CurrentUser() user: TokenUser,
  ) {
    return {
      state: await this.interview.emergencyExit(id, user.id, dto.reason),
    };
  }

  @Post(':id/copilot/interview/finish')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({ summary: '"Finish for now", once the essentials are in' })
  async finish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    return { state: await this.interview.finish(id, user.id) };
  }

  @Get(':id/copilot/first-win')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'The newest knowledge source and how much of it is ready (free)',
  })
  firstWinStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.firstWin.status(id, user.id);
  }

  @Post(':id/copilot/first-win/questions')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary:
      'Three questions from the newest source that it can already answer (behind the credits gate)',
  })
  firstWinQuestions(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: TokenUser,
  ) {
    return this.firstWin.questions(id, user.id);
  }

  @Get(':id/copilot/passages/:chunkId')
  @ChatbotCan(ChatbotCapability.BUILD)
  @RequireFeatureToggle(FeatureToggleKey.WHATSAPP_BOT, EDIT)
  @ApiOperation({
    summary: 'One passage an answer cited, personal details masked',
  })
  async passage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('chunkId', ParseUUIDPipe) chunkId: string,
    @CurrentUser() user: TokenUser,
  ) {
    return { passage: await this.firstWin.passage(id, user.id, chunkId) };
  }
}
