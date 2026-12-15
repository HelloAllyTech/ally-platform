import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { OWN_KEY_COPY } from 'src/billing/constants/wallet.copy';
import { BillingAuditService } from 'src/billing/service/billing-audit.service';
import { CapAlertService } from 'src/billing/service/cap-alert.service';
import { walletEnabled } from 'src/billing/service/spend-caps';
import { LoggerService } from 'src/logger/logger.service';
import {
  ModelRouterKeyService,
  ModelRouterKeyTest,
} from './model-router-key.service';
import { ModelRouterSettingsService } from './model-router-settings.service';
import {
  BUILDER_MODEL_ALLOWLIST,
  isAllowedOwnModel,
  toOpenRouterModel,
} from './openrouter-model';
import { OWN_KEY_REFUSED_EVENT, OwnKeyRefused } from './own-key.constants';

export type FundingMode = 'ally_credits' | 'own_key';

/** What the Credits page shows about the own key. Never the key: its last 4 only. */
export interface OwnKeyStatus {
  /** The wallet and `MODEL_ROUTER_ENABLED` are on (decision 2: hidden otherwise). */
  available: boolean;
  fundingMode: FundingMode;
  fundingChangedAt: string | null;
  key: {
    last4: string;
    setAt: string;
    testedAt: string | null;
    failingSince: string | null;
  } | null;
  /** The builder's own narrowing of Ally's list (OpenRouter ids); null = every model Ally allows. */
  allowlist: string[] | null;
  /** Ally's list, to choose from. */
  allyModels: readonly string[];
}

/** Rows of an UPDATE or DELETE … RETURNING (TypeORM gives `[rows, count]` for those). */
const rowsOf = <T>(result: unknown): T[] =>
  Array.isArray(result) && Array.isArray(result[0])
    ? (result[0] as T[])
    : Array.isArray(result)
      ? (result as T[])
      : [];

const iso = (value: unknown): string | null =>
  value ? new Date(value as string).toISOString() : null;

/**
 * MESH2: a builder's own OpenRouter key, per billing account. Stored with MESH1's encryption
 * (`ModelRouterKeyService.encryptKey`), shown only by its last 4, never logged, never returned.
 * A key is saved only after OpenRouter accepts it; paying with it is its own switch, refused
 * until a key passes; a key refused on a live call is marked failing and the builder hears at
 * once (`CapAlertService.ownKeyFailed`), until Test key passes again.
 */
@Injectable()
export class OwnKeyService {
  private readonly logger = LoggerService.getInstance(OwnKeyService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly keys: ModelRouterKeyService,
    private readonly settings: ModelRouterSettingsService,
    @Optional() private readonly audit?: BillingAuditService,
    @Optional() private readonly alerts?: CapAlertService,
  ) {}

  /** Decision 2: only with the wallet and the env router switch on. */
  available(): boolean {
    return walletEnabled() && this.settings.enabled();
  }

  async status(accountId: string): Promise<OwnKeyStatus> {
    const [row] = await this.dataSource.query(
      `SELECT a.funding_mode, a.funding_changed_at,
              k.last4, k.set_at, k.tested_at, k.failing_since, k.allowlist
         FROM billing_accounts a
         LEFT JOIN account_model_keys k ON k.account_id = a.id
        WHERE a.id = $1`,
      [accountId],
    );
    return {
      available: this.available(),
      fundingMode: (row?.funding_mode as FundingMode) ?? 'ally_credits',
      fundingChangedAt: iso(row?.funding_changed_at),
      key: row?.last4
        ? {
            last4: String(row.last4),
            setAt: iso(row.set_at)!,
            testedAt: iso(row.tested_at),
            failingSince: iso(row.failing_since),
          }
        : null,
      allowlist: Array.isArray(row?.allowlist) ? row.allowlist : null,
      allyModels: BUILDER_MODEL_ALLOWLIST,
    };
  }

  /**
   * Tests the pasted key with OpenRouter (one tiny call, no model) and saves it only when it
   * passes. The answer never carries the key.
   */
  async save(
    accountId: string,
    apiKey: string,
    userId: number,
  ): Promise<{ test: ModelRouterKeyTest; status: OwnKeyStatus }> {
    this.assertAvailable();
    const encrypted = await this.keys.encryptKey(apiKey);
    const test = await this.keys.testKey(apiKey.trim());
    if (!test.ok) {
      return {
        test: this.plainTest(test),
        status: await this.status(accountId),
      };
    }
    await this.dataSource.query(
      `INSERT INTO account_model_keys
         (account_id, key_enc, last4, set_by, set_at, tested_at, failing_since, failure_code)
       VALUES ($1, $2, $3, $4, now(), now(), NULL, NULL)
       ON CONFLICT (account_id) DO UPDATE
         SET key_enc = EXCLUDED.key_enc, last4 = EXCLUDED.last4, set_by = EXCLUDED.set_by,
             set_at = now(), tested_at = now(), failing_since = NULL, failure_code = NULL`,
      [accountId, encrypted.enc, encrypted.last4, userId],
    );
    await this.audit?.record({
      subjectType: 'account',
      subjectId: accountId,
      action: 'own_key_saved',
      after: { last4: encrypted.last4 },
      note: 'Builder saved their own OpenRouter key',
      actorUserId: userId,
    });
    this.settings.forgetOwnKeys();
    return { test, status: await this.status(accountId) };
  }

  /** Tests the saved key. A pass clears a failing mark (the bots start again). */
  async test(
    accountId: string,
  ): Promise<{ test: ModelRouterKeyTest; status: OwnKeyStatus }> {
    this.assertAvailable();
    const [row] = await this.dataSource.query(
      `SELECT key_enc FROM account_model_keys WHERE account_id = $1`,
      [accountId],
    );
    if (!row?.key_enc) throw new BadRequestException(OWN_KEY_COPY.noKey);
    const plain = await this.keys.decryptKey(String(row.key_enc));
    const test = await this.keys.testKey(plain);
    if (test.ok) {
      await this.dataSource.query(
        `UPDATE account_model_keys
            SET tested_at = now(), failing_since = NULL, failure_code = NULL
          WHERE account_id = $1`,
        [accountId],
      );
      this.settings.forgetOwnKeys();
    }
    return {
      test: test.ok ? test : this.plainTest(test),
      status: await this.status(accountId),
    };
  }

  async remove(accountId: string, userId: number): Promise<OwnKeyStatus> {
    const [row] = await this.dataSource.query(
      `SELECT funding_mode FROM billing_accounts WHERE id = $1`,
      [accountId],
    );
    if (row?.funding_mode === 'own_key') {
      throw new ConflictException({
        errorCode: 'own_key_in_use',
        message: OWN_KEY_COPY.removeWhilePaying,
      });
    }
    const removed = await this.dataSource.query(
      `DELETE FROM account_model_keys WHERE account_id = $1 RETURNING last4`,
      [accountId],
    );
    if (rowsOf(removed).length) {
      await this.audit?.record({
        subjectType: 'account',
        subjectId: accountId,
        action: 'own_key_removed',
        note: 'Builder removed their own OpenRouter key',
        actorUserId: userId,
      });
    }
    this.settings.forgetOwnKeys();
    return this.status(accountId);
  }

  /**
   * "Pay with: Ally credits / My own key" (reaches money: the screen confirms it on its own).
   * Own key needs a saved key that passed and isn't failing. Back to credits keeps the key.
   */
  async setFunding(
    accountId: string,
    mode: FundingMode,
    userId: number,
  ): Promise<OwnKeyStatus> {
    if (mode !== 'ally_credits' && mode !== 'own_key') {
      throw new BadRequestException('mode must be ally_credits or own_key');
    }
    if (mode === 'own_key') {
      this.assertAvailable();
      const [key] = await this.dataSource.query(
        `SELECT tested_at, failing_since FROM account_model_keys WHERE account_id = $1`,
        [accountId],
      );
      if (!key?.tested_at || key.failing_since) {
        throw new BadRequestException({
          errorCode: 'own_key_not_tested',
          message: OWN_KEY_COPY.testFirst,
        });
      }
    }
    const before = await this.status(accountId);
    if (before.fundingMode !== mode) {
      await this.dataSource.query(
        `UPDATE billing_accounts
            SET funding_mode = $2, funding_changed_at = now(), funding_changed_by = $3
          WHERE id = $1`,
        [accountId, mode, userId],
      );
      await this.audit?.record({
        subjectType: 'account',
        subjectId: accountId,
        action: 'funding_mode',
        before: { mode: before.fundingMode },
        after: { mode },
        note:
          mode === 'own_key'
            ? 'Builder chose to pay for model calls with their own OpenRouter key'
            : 'Builder chose to pay with Ally credits',
        actorUserId: userId,
      });
    }
    this.settings.forgetOwnKeys();
    return this.status(accountId);
  }

  /** Narrows Ally's list for every bot on the account; empty or null = every model Ally allows. */
  async setAllowlist(
    accountId: string,
    models: string[] | null,
  ): Promise<OwnKeyStatus> {
    const ids = [...new Set((models ?? []).map((m) => toOpenRouterModel(m)))];
    const bad = ids.filter((m) => !isAllowedOwnModel(m));
    if (bad.length) {
      throw new BadRequestException(
        OWN_KEY_COPY.modelsNotAllowed(bad.join(', ')),
      );
    }
    const updated = await this.dataSource.query(
      `UPDATE account_model_keys SET allowlist = $2 WHERE account_id = $1 RETURNING account_id`,
      [accountId, ids.length ? JSON.stringify(ids) : null],
    );
    if (!rowsOf(updated).length)
      throw new BadRequestException(OWN_KEY_COPY.noKey);
    this.settings.forgetOwnKeys();
    return this.status(accountId);
  }

  /**
   * OpenRouter refused the key on a live call: mark it failing (later turns get the
   * out-of-credits notice, crisis still runs on Ally's key) and tell the builder once.
   */
  @OnEvent(OWN_KEY_REFUSED_EVENT, { async: true })
  async onRefused(event: OwnKeyRefused): Promise<void> {
    try {
      const own = await this.settings.ownKeyFor(
        event.chatbotId,
        event.accountId,
      );
      if (!own) return;
      const rows = await this.dataSource.query(
        `UPDATE account_model_keys
            SET failing_since = now(), failure_code = 'refused'
          WHERE account_id = $1 AND failing_since IS NULL
          RETURNING last4`,
        [own.accountId],
      );
      this.settings.forgetOwnKeys();
      const marked = rowsOf<{ last4: string }>(rows);
      if (marked.length) {
        await this.alerts?.ownKeyFailed(own.accountId, marked[0].last4);
      }
    } catch (error) {
      this.logger.warn(
        `Own key failure not recorded: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
  }

  private assertAvailable(): void {
    if (!this.available()) {
      throw new BadRequestException({
        errorCode: 'own_key_unavailable',
        message: OWN_KEY_COPY.notAvailable,
      });
    }
  }

  private plainTest(test: ModelRouterKeyTest): ModelRouterKeyTest {
    return {
      ...test,
      error: `${OWN_KEY_COPY.refusedPrefix} ${test.error ?? ''}`.trim(),
    };
  }
}
