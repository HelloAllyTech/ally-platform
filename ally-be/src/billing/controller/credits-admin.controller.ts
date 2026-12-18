import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ConfirmedAction,
  runConfirmed,
} from 'src/common/confirmed-action/confirmed-action';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  CreditsCutoverDto,
  GrantCreditsDto,
  NoteOnlyDto,
  RenewalDto,
  ReverseGrantDto,
  TransferBudgetDto,
} from '../dto/credits.dto';
import { CreditToolsService } from '../service/credit-tools.service';
import { microsToUsd } from '../util/pricing.util';
import { CreditsCutoverService } from '../service/credits-cutover.service';
import { LedgerService } from '../service/ledger.service';

/**
 * Ally admin → Credits (stage 6): grant and adjust builders' credits, see every account and its
 * ledger, move a chatbot's budget between accounts, and run the cutover grant. Ally staff with
 * `manage_costs` only (server-checked), like the rest of billing admin. Every grant needs a note
 * and lands in the billing history.
 */
@ApiTags('Credits (Ally admin)')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.MANAGE_COSTS)
@Controller('v1/admin/billing/credits')
export class CreditsAdminController {
  constructor(
    private readonly ledger: LedgerService,
    private readonly cutover: CreditsCutoverService,
    private readonly tools: CreditToolsService,
  ) {}

  @ApiOperation({ summary: 'Every builder account with its balance' })
  @Get('accounts')
  accounts() {
    return this.ledger.listAccounts();
  }

  @ApiOperation({
    summary:
      'One account: balance, budgets, spend, grant history, suspension and monthly renewal',
  })
  @Get('accounts/:accountId')
  async account(@Param('accountId', ParseUUIDPipe) accountId: string) {
    return {
      ...(await this.ledger.accountView(accountId)),
      renewal: await this.tools.renewalOf(accountId),
    };
  }

  // ── FX2 D3: reverse, suspend, monthly renewal ──

  @ApiOperation({
    summary: 'What reversing this grant would take back now (its unused part)',
  })
  @Get('grants/:grantId/reversible')
  async reversible(@Param('grantId', ParseUUIDPipe) grantId: string) {
    const r = await this.tools.reversible(grantId);
    return {
      grantId,
      leftUsd: microsToUsd(r.leftMicros),
      freeBalanceUsd: microsToUsd(r.freeMicros),
      reversibleUsd: microsToUsd(r.reversibleMicros),
    };
  }

  @ApiOperation({
    summary:
      'Reverse a grant: take back its unused part (never more than the free balance). Note required',
  })
  @Post('grants/:grantId/reverse')
  reverse(
    @Param('grantId', ParseUUIDPipe) grantId: string,
    @Body() dto: ReverseGrantDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.tools.reverseGrant(grantId, dto, user?.id ?? null);
  }

  @ApiOperation({
    summary: 'Suspend an account: every spend stops. Note required',
  })
  @Post('accounts/:accountId/suspend')
  suspend(
    @Param('accountId', ParseUUIDPipe) accountId: string,
    @Body() dto: NoteOnlyDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.tools.suspend(accountId, dto.note, user?.id ?? null);
  }

  @ApiOperation({ summary: 'Resume a suspended account. Note required' })
  @Post('accounts/:accountId/resume')
  resume(
    @Param('accountId', ParseUUIDPipe) accountId: string,
    @Body() dto: NoteOnlyDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.tools.resume(accountId, dto.note, user?.id ?? null);
  }

  @ApiOperation({
    summary:
      'Set (or change) the monthly renewal: top the free balance back up to an amount on a day each month',
  })
  @Put('accounts/:accountId/renewal')
  setRenewal(
    @Param('accountId', ParseUUIDPipe) accountId: string,
    @Body() dto: RenewalDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.tools.setRenewal(accountId, dto, user?.id ?? null);
  }

  @ApiOperation({ summary: 'Stop the monthly renewal. Note required' })
  @Post('accounts/:accountId/renewal/stop')
  stopRenewal(
    @Param('accountId', ParseUUIDPipe) accountId: string,
    @Body() dto: NoteOnlyDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.tools.stopRenewal(accountId, dto.note, user?.id ?? null);
  }

  @ApiOperation({
    summary: 'Grant credits, or adjust them (never below spent plus set aside)',
  })
  @Post('grants')
  async grant(@Body() dto: GrantCreditsDto, @CurrentUser() user: TokenUser) {
    const result = await this.ledger.grant(dto, user?.id ?? null);
    return this.ledger.accountView(result.accountId);
  }

  @ApiOperation({ summary: "Move a chatbot's budget to another account" })
  @Post('budgets/:chatbotId/transfer')
  transfer(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() dto: TransferBudgetDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.ledger.transferBudget(
      chatbotId,
      { userId: dto.toUserId, accountId: dto.toAccountId },
      user?.id ?? null,
    );
  }

  @ApiOperation({
    summary:
      'Cutover: starting credits for every builder and a starting budget per live chatbot',
  })
  @Post('cutover')
  @ConfirmedAction('credits.cutover', { dryRunField: 'dryRun' })
  runCutover(@Body() dto: CreditsCutoverDto, @CurrentUser() user: TokenUser) {
    return runConfirmed({
      name: 'credits.cutover',
      dryRun: dto.dryRun !== false,
      confirm: dto,
      plan: () => this.cutover.run(true, user?.id ?? null),
      countOf: (r) => r.totals.buildersGranted + r.totals.budgetsSet,
      write: () => this.cutover.run(false, user?.id ?? null),
    });
  }

  @ApiOperation({
    summary: 'Rebuild every ledger counter from its rows now (the nightly job)',
  })
  @Post('rebuild')
  async rebuild() {
    // FX2 M6: what it found and corrected, also in the billing history and alerted.
    const corrected = await this.ledger.rebuild();
    return { rebuilt: true, corrected };
  }
}
