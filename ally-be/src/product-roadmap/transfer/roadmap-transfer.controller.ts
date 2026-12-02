import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { RequestRoadmapTransferDto } from './roadmap-transfer.dto';
import { RoadmapTransferService } from './roadmap-transfer.service';
import type { RoadmapPerson, TransferView } from './roadmap-transfer.types';

const VIEW = { permissions: [PERMISSIONS.VIEW_PRODUCT_ROADMAP] };

/**
 * Hand over or claim a card (its builder) or a draft (its author), and the requests waiting on
 * you (2026-12-02). Roles are checked in the service: asking needs the Idea role and up; only the
 * person asked accepts or declines, and only the asker cancels.
 */
@ApiTags('Roadmap v2')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'roadmap', version: '1' })
export class RoadmapTransferController {
  constructor(private readonly transfers: RoadmapTransferService) {}

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post('items/:code/transfer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Ask to hand an idea's builder role to someone, or to claim it (Idea role and up)",
  })
  async requestCard(
    @Param('code') code: string,
    @Body() dto: RequestRoadmapTransferDto,
    @CurrentUser() user: TokenUser,
  ): Promise<TransferView> {
    return this.transfers.request(user.id, 'card', code, dto);
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post('drafts/:code/transfer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Ask to hand a draft to someone, or to claim it from its author (Idea role and up)',
  })
  async requestDraft(
    @Param('code') code: string,
    @Body() dto: RequestRoadmapTransferDto,
    @CurrentUser() user: TokenUser,
  ): Promise<TransferView> {
    return this.transfers.request(user.id, 'draft', code, dto);
  }

  /** Kept from the shared-drafts change: now a claim request the author accepts, like the route above. */
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post('drafts/:code/claim')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Ask the author for a draft (a claim request); same as POST drafts/:code/transfer { kind: "claim" }',
  })
  async claimDraft(
    @Param('code') code: string,
    @CurrentUser() user: TokenUser,
  ): Promise<TransferView> {
    return this.transfers.request(user.id, 'draft', code, { kind: 'claim' });
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Get('transfers')
  @ApiOperation({
    summary:
      'Pending hand-overs and claims: waiting on you (incoming) and asked by you (outgoing)',
  })
  async list(
    @CurrentUser() user: TokenUser,
  ): Promise<{ incoming: TransferView[]; outgoing: TransferView[] }> {
    return this.transfers.list(user.id);
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post('transfers/:id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a hand-over or claim asked of you' })
  async accept(
    @Param('id') id: string,
    @CurrentUser() user: TokenUser,
  ): Promise<TransferView> {
    return this.transfers.accept(user.id, id);
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post('transfers/:id/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline a hand-over or claim asked of you' })
  async decline(
    @Param('id') id: string,
    @CurrentUser() user: TokenUser,
  ): Promise<TransferView> {
    return this.transfers.decline(user.id, id);
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post('transfers/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a hand-over or claim you asked for' })
  async cancel(
    @Param('id') id: string,
    @CurrentUser() user: TokenUser,
  ): Promise<TransferView> {
    return this.transfers.cancel(user.id, id);
  }

  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Get('people')
  @ApiOperation({
    summary:
      'Everyone a card or draft can be handed to (Idea role and up), for the picker',
  })
  async people(
    @CurrentUser() user: TokenUser,
  ): Promise<{ people: RoadmapPerson[] }> {
    return this.transfers.people(user.id);
  }
}
