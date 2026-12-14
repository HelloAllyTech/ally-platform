import { Controller, Get, Header, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { ApiAuthGuard } from 'src/auth/guards/api-auth.guard';
import { ModelRouterKeyService } from './model-router-key.service';

/**
 * MESH1: ally-ai's way to the OpenRouter key Ally admins set on the screen. Service key only
 * (`x-api-key`, the same guard as `prompts/by-codes`), never a user token; left out of the API
 * docs; never cached by a proxy. ally-ai keeps the answer in memory for 5 minutes and never
 * logs it. Nothing here is written to a log.
 */
@ApiExcludeController()
@Controller('v1/internal/model-router')
export class ModelRouterInternalController {
  constructor(private readonly keys: ModelRouterKeyService) {}

  @Get('key')
  @UseGuards(ApiAuthGuard)
  @Header('Cache-Control', 'no-store')
  async key(): Promise<{ apiKey: string | null }> {
    return { apiKey: (await this.keys.apiKey()) ?? null };
  }
}
