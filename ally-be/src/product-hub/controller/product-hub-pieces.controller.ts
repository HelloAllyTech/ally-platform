import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  ProductHubEvidenceDto,
  ProductHubNeededDto,
  ProductHubReopenDto,
  ProductHubWithdrawDto,
} from '../dto/product-hub-pieces.dto';
import { PieceStateService } from '../pieces/piece-state.service';

type AuthedRequest = { user: { id: number } };

/**
 * An idea's pieces, their criteria and evidence (chunk 05). Every route needs the PRODUCT_HUB
 * toggle (class level) and touches only the caller's own ideas. Locking is code's decision (HP3);
 * only a person reopens (rule 6). Nothing here calls a model, starts a job or tells anyone.
 */
@ApiTags('Product Hub')
@Controller('v1/product-hub')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.PRODUCT_HUB)
export class ProductHubPiecesController {
  constructor(private readonly pieces: PieceStateService) {}

  @Get('pieces/summary')
  @ApiOperation({
    summary: 'My ideas: n of m needed pieces locked, per idea with pieces',
  })
  summary(@Req() req: AuthedRequest) {
    return this.pieces.summaries(req.user.id);
  }

  @Get('ideas/:id/pieces')
  @ApiOperation({
    summary:
      "One of my ideas' pieces: criteria, verdicts, evidence, proposals, history",
  })
  view(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.pieces.view(req.user.id, id);
  }

  @Post('ideas/:id/pieces')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Set up pieces: pin each at its current criteria (HP5)',
  })
  pin(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.pieces.pin(req.user.id, id);
  }

  @Post('ideas/:id/pieces/:pieceId/evidence')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record an answer or a source against one criterion',
  })
  record(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pieceId', ParseUUIDPipe) pieceId: string,
    @Body() dto: ProductHubEvidenceDto,
    @Req() req: AuthedRequest,
  ) {
    return this.pieces.recordEvidence(req.user.id, id, pieceId, dto);
  }

  @Delete('ideas/:id/pieces/:pieceId/evidence/:evidenceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Withdraw evidence from an open piece (kept, marked withdrawn)',
  })
  withdraw(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pieceId', ParseUUIDPipe) pieceId: string,
    @Param('evidenceId', ParseUUIDPipe) evidenceId: string,
    @Body() dto: ProductHubWithdrawDto,
    @Req() req: AuthedRequest,
  ) {
    return this.pieces.withdrawEvidence(
      req.user.id,
      id,
      pieceId,
      evidenceId,
      dto?.reason,
    );
  }

  @Patch('ideas/:id/pieces/:pieceId/needed')
  @ApiOperation({
    summary: 'Say whether a "required if it has screens" piece is needed',
  })
  needed(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pieceId', ParseUUIDPipe) pieceId: string,
    @Body() dto: ProductHubNeededDto,
    @Req() req: AuthedRequest,
  ) {
    return this.pieces.setNeeded(req.user.id, id, pieceId, dto.needed);
  }

  @Post('ideas/:id/pieces/:pieceId/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Reopen a locked piece (the reopen_piece decision's holder)",
  })
  reopen(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pieceId', ParseUUIDPipe) pieceId: string,
    @Body() dto: ProductHubReopenDto,
    @Req() req: AuthedRequest,
  ) {
    return this.pieces.reopen(req.user.id, id, pieceId, dto);
  }

  @Post('ideas/:id/pieces/:pieceId/proposals/:proposalId/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a reopening proposal: reopens its checks' })
  accept(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pieceId', ParseUUIDPipe) pieceId: string,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.pieces.decideProposal(
      req.user.id,
      id,
      pieceId,
      proposalId,
      true,
    );
  }

  @Post('ideas/:id/pieces/:pieceId/proposals/:proposalId/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Decline a reopening proposal: the piece stays locked',
  })
  decline(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pieceId', ParseUUIDPipe) pieceId: string,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.pieces.decideProposal(
      req.user.id,
      id,
      pieceId,
      proposalId,
      false,
    );
  }

  @Post('ideas/:id/pieces/:pieceId/move-to-current')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Move a piece to its piece's newest criteria version; it is checked again",
  })
  move(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pieceId', ParseUUIDPipe) pieceId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.pieces.moveToCurrent(req.user.id, id, pieceId);
  }
}
