import { ForbiddenException, Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { BotAiSettingsService } from 'src/llm/router/bot-ai-settings.service';
import { PrivacyLevel } from 'src/llm/router/router.types';
import { AI_COSTS_CREATOR_ONLY } from '../constants/wallet.copy';
import { microsToUsd } from '../util/pricing.util';
import { WalletService } from './wallet.service';

/** The copilot's names for a bot's AI and costs settings (the registry's `wallet` source). */
export type WalletFieldKey =
  | 'privacyLevel'
  | 'modelChoice'
  | 'botMonthlyCap'
  | 'conversationCap';

/** The two that are money: only the creator sees their amounts. */
export const MONEY_FIELD_KEYS: readonly WalletFieldKey[] = [
  'botMonthlyCap',
  'conversationCap',
];

export type WalletFieldValues = Record<WalletFieldKey, unknown>;

export const usdOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n =
    typeof value === 'number'
      ? value
      : Number(String(value).replace(/^\$/, ''));
  return Number.isFinite(n) ? n : Number.NaN;
};

/**
 * MESH2: a bot's AI and costs settings, read and written for the copilot's config registry
 * (`ConfigRegistryService`, source `wallet`). Every write goes through the services the screen
 * uses (`WalletService.setCap`, `BotAiSettingsService.set`), so the same checks hold: the minimum
 * and maximum limit, the allowed models, safety never choosable, Open only with its warning
 * ticked (which a card can't do, so the copilot can't choose Open). Creator only, as on the screen.
 */
@Injectable()
export class BotWalletFieldsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly wallet: WalletService,
    private readonly moduleRef: ModuleRef,
  ) {}

  enabled(): boolean {
    return this.wallet.enabled();
  }

  private aiSettings(): BotAiSettingsService {
    return this.moduleRef.get(BotAiSettingsService, { strict: false });
  }

  async isCreator(chatbotId: string, userId: number): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `SELECT created_by FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    return (
      Boolean(row?.created_by) && Number(row.created_by) === Number(userId)
    );
  }

  /** The four values. Limits in dollars (null = no limit). */
  async values(chatbotId: string): Promise<WalletFieldValues> {
    const [ai, caps] = await Promise.all([
      this.aiSettings().view(chatbotId),
      this.wallet.botCaps(chatbotId),
    ]);
    return {
      privacyLevel: ai.privacy,
      modelChoice: ai.modelChoice,
      botMonthlyCap:
        caps.month.capMicros === null
          ? null
          : microsToUsd(caps.month.capMicros),
      conversationCap:
        caps.conversation.capMicros === null
          ? null
          : microsToUsd(caps.conversation.capMicros),
    };
  }

  async write(
    chatbotId: string,
    key: WalletFieldKey,
    value: unknown,
    userId: number,
  ): Promise<void> {
    if (!(await this.isCreator(chatbotId, userId))) {
      throw new ForbiddenException({
        errorCode: 'only_creator',
        message: AI_COSTS_CREATOR_ONLY,
      });
    }
    switch (key) {
      case 'privacyLevel':
        // No card can tick the Open warning, so Open is refused here (W17) and set on the screen.
        await this.aiSettings().set(
          chatbotId,
          { privacyLevel: value as PrivacyLevel, acceptOpenWarning: false },
          userId,
        );
        return;
      case 'modelChoice':
        await this.aiSettings().set(
          chatbotId,
          { modelChoice: value as never },
          userId,
        );
        return;
      case 'botMonthlyCap':
      case 'conversationCap':
        await this.wallet.setCap(
          'bot',
          chatbotId,
          key === 'botMonthlyCap' ? 'month' : 'conversation',
          usdOrNull(value),
          userId,
        );
        return;
    }
  }
}
