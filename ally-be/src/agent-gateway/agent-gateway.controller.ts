import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from 'src/auth/decorators/auth.metadata';
import { AgentGatewayService } from './agent-gateway.service';

/**
 * The shared agent gateway (docs/strategy-agent/port-langgraph.md §3): the tools an agent in
 * ally-ai calls back mid-run, for any registered agent. Machine-only: `@Public()` to the
 * user-auth guard, and no user JWT is ever read here; the only credential is the run token ally-be
 * signed for this run (`Authorization: Bearer`). Every check is in AgentGatewayService.
 *
 * Separate from the chatbot's gateway (`v1/internal/agent`) and Debrief's
 * (`v1/internal/debrief`), which keep their own tokens and rules.
 */
@ApiExcludeController()
@Controller('v1/internal/agent-gateway')
export class AgentGatewayController {
  constructor(private readonly gateway: AgentGatewayService) {}

  @Public()
  @Post('tools/:name')
  @HttpCode(200)
  tool(
    @Param('name') name: string,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
    @Headers('x-agent-call-id') callId?: string,
  ): Promise<Record<string, unknown>> {
    return this.gateway.call(name, authorization, body, callId || undefined);
  }
}
