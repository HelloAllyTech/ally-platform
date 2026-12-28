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
import { CopilotGatewayService } from './copilot-gateway.service';

/**
 * The Copilot core's gateway (AF1): machine-only, `@Public()` to the user guard; the only
 * credential is the `copilot_run` token ally-be signed for the run. Every check is in
 * CopilotGatewayService.
 */
@ApiExcludeController()
@Controller('v1/internal/copilot')
export class CopilotGatewayController {
  constructor(private readonly gateway: CopilotGatewayService) {}

  @Public()
  @Post('context')
  @HttpCode(200)
  context(@Headers('authorization') authorization: string | undefined) {
    return this.gateway.context(authorization);
  }

  @Public()
  @Post('tools/:name')
  @HttpCode(200)
  tool(
    @Param('name') name: string,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
    @Headers('x-agent-call-id') callId?: string,
  ) {
    return this.gateway.tool(name, authorization, body, callId || undefined);
  }

  @Public()
  @Post('propose/:name')
  @HttpCode(200)
  propose(
    @Param('name') name: string,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    return this.gateway.propose(name, authorization, body);
  }
}
