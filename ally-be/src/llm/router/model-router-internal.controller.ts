import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { ApiAuthGuard } from 'src/auth/guards/api-auth.guard';
import { ModelRouterKeyService } from './model-router-key.service';
import { ModelRouterSettingsService } from './model-router-settings.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * MESH1: ally-ai's way to the OpenRouter key Ally admins set on the screen. Service key only
 * (`x-api-key`, the same guard as `prompts/by-codes`), never a user token; left out of the API
 * docs; never cached by a proxy. ally-ai keeps the answer in memory for 5 minutes and never
 * logs it. Nothing here is written to a log.
 */
@ApiExcludeController()
@Controller('v1/internal/model-router')
export class ModelRouterInternalController {
  constructor(
    private readonly keys: ModelRouterKeyService,
    private readonly settings: ModelRouterSettingsService,
  ) {}

  /**
   * Ally's key; or, with `ref` (MESH2: a route ticket's `keyRef`), that account's own key, and
   * only while it pays with it and OpenRouter hasn't refused it. Never Ally's key in its place:
   * null means "refused", and ally-ai answers the turn as out of credits.
   */
  @Get('key')
  @UseGuards(ApiAuthGuard)
  @Header('Cache-Control', 'no-store')
  async key(@Query('ref') ref?: string): Promise<{ apiKey: string | null }> {
    if (ref !== undefined) {
      if (!UUID.test(ref)) return { apiKey: null };
      const own = await this.settings.ownKeyFor(null, ref);
      if (!own) return { apiKey: null };
      return {
        apiKey: (await this.settings.ownKeyPlainFor(own.accountId)) ?? null,
      };
    }
    return { apiKey: (await this.keys.apiKey()) ?? null };
  }
}
