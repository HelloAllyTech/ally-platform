import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ApiAuthGuard } from 'src/auth/guards/api-auth.guard';
import { AgentCodeQuestionService } from './agent-code-question.service';

/**
 * The code-question runner's callbacks (`.github/workflows/agent-code-question.yml`), with the
 * service key as Builder's runner uses it. The runner reads the question, posts its answer and
 * its measured cost. Nothing here takes an agent's run token.
 */
@ApiTags('Agent code questions (machine)')
@ApiSecurity('x-api-key')
@UseGuards(ApiAuthGuard)
@Controller({ path: 'agent-gateway/code-questions', version: '1' })
export class AgentCodeQuestionController {
  constructor(private readonly questions: AgentCodeQuestionService) {}

  @Get(':id/prompt')
  @ApiOperation({
    summary: 'The question a running code-question job answers.',
  })
  async prompt(@Param('id', ParseUUIDPipe) id: string) {
    const out = await this.questions.prompt(id);
    if (!out)
      throw new NotFoundException('No running code question with that id.');
    return out;
  }

  @Post(':id/answer')
  @ApiOperation({
    summary: 'File the answer (answer, citations as file:line, confidence).',
  })
  answer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.questions.answer(id, body);
  }

  @Post(':id/failed')
  @ApiOperation({ summary: 'The job could not answer.' })
  async failed(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { error?: string },
  ) {
    await this.questions.fail(id, String(body?.error ?? 'runner failed'));
    return { ok: true };
  }

  @Post(':id/cost')
  @ApiOperation({
    summary: "The job's measured usage (opencode-usage.py output).",
  })
  cost(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.questions.cost(id, body);
  }
}
