import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { walletEnabled } from 'src/billing/service/spend-caps';
import { copilotModelsEnabled } from 'src/assistant-copilot/models/copilot-models';
import { ModelRouterSettingsService } from '../model-router-settings.service';
import { recipeEnabled } from './recipe-switch';
import {
  designerEnabled,
  helpersEnabled,
  shelfEnabled,
  wisdomEnabled,
} from 'src/shelf/shelf-switch';

export interface PlatformSwitches {
  /** `MESH_RECIPE_ENABLED`: each part's AI and cost block, Safety models, Dress rehearsal. */
  recipe: boolean;
  /** `MESH_WALLET_ENABLED`: the MESH2 AI and costs card, budgets and own key. */
  wallet: boolean;
  /** The model router is on (Ally admin → Models): only then can a routed model change. */
  router: boolean;
  /** MESH4: `MESH_COPILOT_MODELS_ENABLED` with the two above: the Copilot's model and cost tools. */
  copilotModels: boolean;
  /** MESH5: `MESH_SHELF_ENABLED`: the shelf, Save this part, Suggest to Ally, staff's shelf. */
  shelf: boolean;
  /** MESH5: the four starter helpers (with the shelf and the recipe). */
  helpers: boolean;
  /** MESH5: the designer in the Copilot (with the shelf and the Copilot's model tools). */
  designer: boolean;
  /** MESH5: shared model wisdom (scores, proposals; builders' suggestions need the recipe). */
  wisdom: boolean;
}

/**
 * MESH3-FX D (M3-6): the server says which platform switches are on, and the screens draw from
 * that. A builder block or an admin view whose switch is off isn't drawn and never asks; one
 * whose switch is on shows its errors as errors (no more "a 404 means hide").
 */
@ApiTags('Platform switches')
@ApiBearerAuth()
@ApiSecurity('access-token')
@UseGuards(AuthGuard('jwt'))
@Controller('v1/platform/switches')
export class PlatformSwitchesController {
  constructor(private readonly settings: ModelRouterSettingsService) {}

  @Get()
  @ApiOperation({
    summary: 'Which platform switches are on (no secrets, no amounts)',
  })
  async switches(): Promise<PlatformSwitches> {
    const state = await this.settings.routing().catch(() => null);
    return {
      recipe: recipeEnabled(),
      wallet: walletEnabled(),
      router: Boolean(state?.routerEnabled),
      copilotModels: copilotModelsEnabled(),
      shelf: shelfEnabled(),
      helpers: helpersEnabled(),
      designer: designerEnabled(),
      wisdom: wisdomEnabled(),
    };
  }
}
