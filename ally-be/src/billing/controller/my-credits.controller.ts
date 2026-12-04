import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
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
  ) {}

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
}
