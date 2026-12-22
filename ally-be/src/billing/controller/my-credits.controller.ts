import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ModuleRef } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { SetBudgetDto, SharingDto, TopUpBudgetDto } from '../dto/credits.dto';
import { LedgerService } from '../service/ledger.service';
import { WalletService } from '../service/wallet.service';
import {
  SetAccountLimitDto,
  SetAiSettingsDto,
  SetBotLimitsDto,
} from '../dto/wallet.dto';
import { BotAiSettingsService } from 'src/llm/router/bot-ai-settings.service';
import { PrivacyLevel } from 'src/llm/router/router.types';
import { MONEY_COPY } from '../constants/money.copy';

/**
 * The builder's credits (stage 6, D1): their own Credits page, and each assistant's Budget and
 * sharing (CR4: the budget split equally among invited people, the pool and its per-visitor cap).
 *
 * FX2 D2/D4 (decided 3 Dec): only the account that pays sees dollars and moves money.
 * - Plan and credits (`GET v1/me/credits`): creators (and anyone Ally already gave an account) only.
 * - A chatbot's budget in dollars, its top-up and its sharing: its creator only.
 * - Its other owners see the budget as Enough / Running low / Used up, with no amounts, and
 *   "Ask {creator} to add more." Editors, responders and viewers don't see the budget.
 * Every check is on the server; a non-member still gets 404 from `assertCan`.
 */
@ApiTags('Credits')
@ApiBearerAuth()
@ApiSecurity('access-token')
@UseGuards(AuthGuard('jwt'))
@Controller('v1/me/credits')
export class MyCreditsController {
  constructor(
    private readonly ledger: LedgerService,
    private readonly moduleRef: ModuleRef,
    private readonly dataSource: DataSource,
    @Optional() private readonly walletService?: WalletService,
  ) {}

  private wallet(): WalletService {
    if (!this.walletService) throw new NotFoundException();
    return this.walletService;
  }

  /** MESH2: resolved lazily, like the chatbot module (the router module reads billing). */
  private aiSettings(): BotAiSettingsService {
    return this.moduleRef.get(BotAiSettingsService, { strict: false });
  }

  /** MESH2: every wallet route is 404 while `MESH_WALLET_ENABLED` is off (off = today). */
  private assertWallet(): void {
    if (!this.walletService?.enabled()) throw new NotFoundException();
  }

  /** The caller's own billing account, for the account's limits and usage (payers only). */
  private async payerAccount(userId: number): Promise<string> {
    const existing = await this.ledger.findAccount(userId);
    if (existing) return existing;
    if (await this.ledger.isCreator(userId)) {
      return this.ledger.accountFor(userId);
    }
    throw new ForbiddenException({
      errorCode: 'not_a_payer',
      message: MONEY_COPY.notAPayer,
    });
  }

  /** Resolved lazily: billing is global and must not import the chatbot module. */
  private access(): ChatbotAccessService {
    return this.moduleRef.get(ChatbotAccessService, { strict: false });
  }

  /**
   * Who the caller is to this chatbot's money: its creator, another owner, or nobody who may see
   * it. A non-member gets 404 (from `assertCan`), as on every assistant route.
   */
  private async moneyRole(
    chatbotId: string,
    userId: number,
  ): Promise<{ role: 'creator' | 'owner'; creatorName: string }> {
    await this.access().assertCan(chatbotId, ChatbotCapability.VIEW, userId);
    const [bot] = await this.dataSource.query(
      `SELECT c.created_by AS "createdBy", u.name AS "creatorName"
         FROM chatbots c LEFT JOIN users u ON u.id = c.created_by WHERE c.id = $1`,
      [chatbotId],
    );
    const creatorName: string =
      bot?.creatorName?.trim() || MONEY_COPY.theCreator;
    if (bot?.createdBy && Number(bot.createdBy) === Number(userId)) {
      return { role: 'creator', creatorName };
    }
    const roles = (await this.access().rolesOn(chatbotId, userId)) as string[];
    if (roles.includes('owner')) return { role: 'owner', creatorName };
    throw new ForbiddenException({
      errorCode: 'budget_not_yours',
      message: MONEY_COPY.notForYou,
    });
  }

  private async assertCreator(chatbotId: string, userId: number) {
    const { role, creatorName } = await this.moneyRole(chatbotId, userId);
    if (role !== 'creator') {
      throw new ForbiddenException({
        errorCode: 'only_creator',
        message: MONEY_COPY.onlyCreator(creatorName),
      });
    }
  }

  @ApiOperation({
    summary:
      'Granted, used and remaining free balance, set aside, spend by task kind, chatbot and day, grant history, paused work (the account that pays only)',
  })
  @Get()
  async mine(@CurrentUser() user: TokenUser) {
    // FX2 D2: only someone who pays sees this: a creator, or someone Ally gave an account.
    const payer =
      (await this.ledger.isCreator(user.id)) ||
      Boolean(await this.ledger.findAccount(user.id));
    if (!payer) {
      throw new ForbiddenException({
        errorCode: 'not_a_payer',
        message: MONEY_COPY.notAPayer,
      });
    }
    return {
      ...(await this.ledger.creditsFor(user.id, { forOwner: true })),
      pausedJobs: await this.ledger.pausedForUser(user.id),
    };
  }

  @ApiOperation({
    summary:
      "A chatbot's budget: in dollars for its creator; Enough / Running low / Used up for its other owners",
  })
  @Get('chatbots/:chatbotId/budget')
  async budget(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @CurrentUser() user: TokenUser,
  ) {
    const { role, creatorName } = await this.moneyRole(chatbotId, user.id);
    if (role === 'creator') return this.ledger.budgetView(chatbotId);
    return {
      readOnly: true,
      status: await this.ledger.budgetStatus(chatbotId),
      creatorName,
      askCreator: MONEY_COPY.askCreator(creatorName),
    };
  }

  @ApiOperation({
    summary:
      'Set what is set aside for this chatbot (moves money from the free balance; lowering is clamped at spent). Creator only',
  })
  @Put('chatbots/:chatbotId/budget')
  async setBudget(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() dto: SetBudgetDto,
    @CurrentUser() user: TokenUser,
  ) {
    await this.assertCreator(chatbotId, user.id);
    const result = await this.ledger.setBudget(
      chatbotId,
      dto.setAsideUsd,
      user.id,
    );
    return {
      ...(await this.ledger.budgetView(chatbotId)),
      clamped: result.clamped,
      warning: result.warning,
    };
  }

  @ApiOperation({
    summary: "Add to this chatbot's budget from the free balance. Creator only",
  })
  @Post('chatbots/:chatbotId/budget/top-up')
  async topUp(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() dto: TopUpBudgetDto,
    @CurrentUser() user: TokenUser,
  ) {
    await this.assertCreator(chatbotId, user.id);
    const result = await this.ledger.topUpBudget(
      chatbotId,
      dto.amountUsd,
      user.id,
    );
    return {
      ...(await this.ledger.budgetView(chatbotId)),
      clamped: result.clamped,
      warning: result.warning,
    };
  }

  @ApiOperation({
    summary:
      "CR4: how this assistant's budget is shared: the pool % for everyone not invited by name (null = the default) and the per-visitor cap. Creator only",
  })
  @Put('chatbots/:chatbotId/sharing')
  async setSharing(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() dto: SharingDto,
    @CurrentUser() user: TokenUser,
  ) {
    await this.assertCreator(chatbotId, user.id);
    return {
      sharing: await this.ledger.setSharing(
        chatbotId,
        {
          poolPercent: dto.poolPercent as number | null,
          visitorCapUsd: dto.visitorCapUsd as number | null,
          visitorCapPeriod: dto.visitorCapPeriod ?? null,
        },
        user.id,
      ),
    };
  }

  // ── MESH2: limits, usage, AI settings (behind MESH_WALLET_ENABLED) ──────

  @ApiOperation({
    summary:
      "MESH2: the account's monthly and quarterly limits, with what's used (the account that pays only)",
  })
  @Get('limits')
  async accountLimits(@CurrentUser() user: TokenUser) {
    this.assertWallet();
    return this.wallet().accountCaps(await this.payerAccount(user.id));
  }

  @ApiOperation({
    summary: 'MESH2: set or clear an account limit (null clears)',
  })
  @Put('limits')
  async setAccountLimit(
    @Body() dto: SetAccountLimitDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.assertWallet();
    const account = await this.payerAccount(user.id);
    await this.wallet().setCap(
      'account',
      account,
      dto.period,
      dto.usd,
      user.id,
      { acceptBelowSpend: dto.acceptBelowSpend },
    );
    return this.wallet().accountCaps(account);
  }

  @ApiOperation({
    summary:
      'MESH2: spend by bot, job group and day, and the biggest bot and group (the account that pays only)',
  })
  @Get('usage')
  async usage(
    @CurrentUser() user: TokenUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    this.assertWallet();
    return this.wallet().usageReport(await this.payerAccount(user.id), {
      from,
      to,
    });
  }

  @ApiOperation({
    summary:
      "MESH2: a bot's AI and costs card: limits, usage, privacy and models. Prices and amounts for its creator; statuses for its other owners",
  })
  @Get('chatbots/:chatbotId/ai-costs')
  async aiCosts(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @CurrentUser() user: TokenUser,
  ) {
    this.assertWallet();
    const { role, creatorName } = await this.moneyRole(chatbotId, user.id);
    const ai = await this.aiSettings().view(chatbotId);
    const caps = await this.wallet().botCaps(chatbotId);
    if (role !== 'creator') {
      const cap = caps.month.capMicros;
      const used = caps.month.usedMicros;
      return {
        readOnly: true,
        creatorName,
        askCreator: MONEY_COPY.askCreator(creatorName),
        monthLimit:
          cap === null
            ? null
            : used >= cap
              ? 'used_up'
              : used >= cap * 0.8
                ? 'running_low'
                : 'enough',
        privacy: ai.privacy,
        packDefault: ai.packDefault,
        modelChoice: ai.modelChoice,
      };
    }
    const prices: Record<string, number | null> = {};
    // FX20 G5 (T20-10): every price on the card from the bot's measured tokens per reply.
    const measured = (model: string) =>
      this.wallet()
        .costEstimate(model, chatbotId, { replies: 0 })
        .then((e) => e.perReplyMicros);
    for (const model of ai.models) {
      prices[model] = await measured(model);
    }
    return {
      readOnly: false,
      limits: caps,
      usage: await this.wallet().botUsage(chatbotId),
      ...ai,
      pricePerReplyMicros: prices,
      // MESH3-FX E: the card's "about $x a reply", from the same estimator as each part's block.
      replyEstimate: ai.answeringModel
        ? {
            model: ai.answeringModel,
            micros: await measured(ai.answeringModel),
          }
        : null,
    };
  }

  @ApiOperation({
    summary:
      "MESH2: set or clear a bot's monthly limit and conversation ceiling (null clears). Creator only",
  })
  @Put('chatbots/:chatbotId/limits')
  async setBotLimits(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() dto: SetBotLimitsDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.assertWallet();
    await this.assertCreator(chatbotId, user.id);
    if (dto.monthUsd !== undefined) {
      await this.wallet().setCap(
        'bot',
        chatbotId,
        'month',
        dto.monthUsd,
        user.id,
        { acceptBelowSpend: dto.acceptBelowSpend },
      );
    }
    if (dto.conversationUsd !== undefined) {
      await this.wallet().setCap(
        'bot',
        chatbotId,
        'conversation',
        dto.conversationUsd,
        user.id,
      );
    }
    return this.wallet().botCaps(chatbotId);
  }

  @ApiOperation({
    summary:
      "MESH2: a bot's privacy level (Open needs the warning ticked) and models (Standard, or one per job group from the allowed list). Creator only",
  })
  @Put('chatbots/:chatbotId/ai-settings')
  async setAiSettings(
    @Param('chatbotId', ParseUUIDPipe) chatbotId: string,
    @Body() dto: SetAiSettingsDto,
    @CurrentUser() user: TokenUser,
  ) {
    this.assertWallet();
    await this.assertCreator(chatbotId, user.id);
    return this.aiSettings().set(
      chatbotId,
      {
        privacyLevel: dto.privacyLevel as PrivacyLevel | undefined,
        acceptOpenWarning: dto.acceptOpenWarning,
        modelChoice: dto.modelChoice,
      },
      user.id,
    );
  }
}
