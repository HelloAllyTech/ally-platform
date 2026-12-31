import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'node:crypto';
import { CryptoService } from 'src/common/service/crypto.service';
import { LoggerService } from 'src/logger/logger.service';
import { DataSource, Repository } from 'typeorm';
import { StorypotOauthState } from '../entity/storypot-oauth-state.entity';
import { StorypotSocialAccount } from '../entity/storypot-social-account.entity';
import { FacebookAdapter } from '../social/facebook-adapter';
import { InstagramAdapter } from '../social/instagram-adapter';
import { LinkedinAdapter } from '../social/linkedin-adapter';
import {
  PLATFORM_ACCOUNT_KINDS,
  PLATFORM_NAMES,
  SocialTokens,
  STORYPOT_PLATFORMS,
  StorypotPlatform,
  StorypotSocialAdapter,
} from '../social/social-adapter';
import { FLAKY_SUFFIX, TestSocialAdapter } from '../social/test-adapter';
import { storypotConfig } from '../storypot.config';
import { STORYPOT_ERROR } from '../storypot.constants';
import { StorypotSettingsService } from './storypot-settings.service';

const STATE_MINUTES = 10;
const MAX_ACCOUNTS = 20;
/** Refresh a token when it has less than this long left. */
const REFRESH_AHEAD_MS = 7 * 24 * 60 * 60 * 1000;

const sha = (value: string) => createHash('sha256').update(value).digest('hex');

/**
 * An organisation's connected social accounts (only an Owner connects or removes one).
 *
 * Connecting uses each platform's own sign-in page and nothing else: Storypot never asks
 * for a social media password. The callback is protected by a one-time state value tied to
 * the person and the organisation. Tokens are encrypted before they are stored, are never
 * logged, never sent to the browser or the AI, are refreshed before they expire, and are
 * deleted when the account is disconnected.
 */
@Injectable()
export class StorypotAccountsService {
  private readonly logger = LoggerService.getInstance(
    StorypotAccountsService.name,
  );
  private readonly real: Record<StorypotPlatform, StorypotSocialAdapter> = {
    instagram: new InstagramAdapter(),
    facebook: new FacebookAdapter(),
    linkedin: new LinkedinAdapter(),
  };
  private readonly test: Record<StorypotPlatform, StorypotSocialAdapter> = {
    instagram: new TestSocialAdapter('instagram'),
    facebook: new TestSocialAdapter('facebook'),
    linkedin: new TestSocialAdapter('linkedin'),
  };

  constructor(
    @InjectRepository(StorypotSocialAccount)
    private readonly accounts: Repository<StorypotSocialAccount>,
    @InjectRepository(StorypotOauthState)
    private readonly states: Repository<StorypotOauthState>,
    private readonly dataSource: DataSource,
    private readonly crypto: CryptoService,
    private readonly settings: StorypotSettingsService,
  ) {}

  /** A real account can be connected only when Ally's app for the platform and the token key are set. */
  canConnect(platform: StorypotPlatform): boolean {
    return !!storypotConfig.tokenKey() && this.real[platform].configured();
  }

  realAdapter(platform: StorypotPlatform): StorypotSocialAdapter {
    return this.real[platform];
  }

  /**
   * The adapter a post goes through. Test mode is the default: the real one is used only
   * for a real account, on a platform whose "real posting" switch Ally staff turned on.
   */
  async adapterFor(
    account: Pick<StorypotSocialAccount, 'platform' | 'pretend'>,
  ): Promise<{ adapter: StorypotSocialAdapter; test: boolean }> {
    const switches = await this.settings.get('switches');
    const real =
      !account.pretend &&
      switches.realPosting[account.platform] === true &&
      this.canConnect(account.platform);
    return real
      ? { adapter: this.real[account.platform], test: false }
      : { adapter: this.test[account.platform], test: true };
  }

  private redirectUri(platform: StorypotPlatform): string {
    return `${storypotConfig.webUrl()}/storypot/accounts/return/${platform}`;
  }

  /** What the accounts page shows. Never a token, never anything about one but "needs reconnecting". */
  async list(tenantId: string) {
    const [rows, switches] = await Promise.all([
      this.accounts.find({
        where: { tenantId, status: 'active' },
        order: { connectedAt: 'ASC' },
      }),
      this.settings.get('switches'),
    ]);
    return {
      accounts: rows.map((a) => this.shown(a)),
      platforms: STORYPOT_PLATFORMS.map((platform) => ({
        platform,
        name: PLATFORM_NAMES[platform],
        accountKind: PLATFORM_ACCOUNT_KINDS[platform],
        /** False: Ally's app for this platform is not set up here, so only pretend accounts. */
        canConnect: this.canConnect(platform),
        /** False: test mode. Posts to this platform go nowhere. */
        realPosting:
          switches.realPosting[platform] === true && this.canConnect(platform),
      })),
    };
  }

  shown(a: StorypotSocialAccount) {
    return {
      id: a.id,
      platform: a.platform,
      name: a.name,
      accountKind: PLATFORM_ACCOUNT_KINDS[a.platform],
      pretend: a.pretend,
      needsReconnect: a.needsReconnect,
      /** The permission runs out within a week and could not be renewed: connect again soon. */
      expiresSoon:
        !a.needsReconnect &&
        !!a.tokenExpiresAt &&
        a.tokenExpiresAt.getTime() < Date.now() + REFRESH_AHEAD_MS,
      connectedAt: a.connectedAt,
    };
  }

  private async assertRoom(tenantId: string): Promise<void> {
    const count = await this.accounts.count({
      where: { tenantId, status: 'active' },
    });
    if (count >= MAX_ACCOUNTS) {
      throw new BadRequestException(
        `An organisation can connect up to ${MAX_ACCOUNTS} accounts. Remove one first.`,
      );
    }
  }

  /** Step 1 of connecting: the platform's own sign-in address, with a one-time state. */
  async start(tenantId: string, userId: number, platform: StorypotPlatform) {
    if (!this.canConnect(platform)) {
      throw new ServiceUnavailableException({
        message: `${PLATFORM_NAMES[platform]} is not set up on Ally yet, so a real account cannot be connected.`,
        errorCode: STORYPOT_ERROR.cannotConnect,
      });
    }
    await this.assertRoom(tenantId);
    const state = randomBytes(32).toString('base64url');
    await this.states.insert({
      stateHash: sha(state),
      tenantId,
      userId,
      platform,
      expiresAt: new Date(Date.now() + STATE_MINUTES * 60_000),
    });
    return {
      url: this.real[platform].authorizeUrl(state, this.redirectUri(platform)),
    };
  }

  /**
   * Step 2: the person came back from the platform. The state must be one this same person
   * started, in this same organisation, for this platform, in the last ten minutes, and it
   * works once: it is used up before the code is exchanged, whatever happens next.
   */
  async complete(
    tenantId: string,
    userId: number,
    platform: StorypotPlatform,
    code: string,
    state: string,
  ) {
    const used = await this.dataSource.query(
      `UPDATE "storypot_oauth_states" SET "used_at" = now()
        WHERE "state_hash" = $1 AND "tenant_id" = $2 AND "user_id" = $3 AND "platform" = $4
          AND "used_at" IS NULL AND "expires_at" > now()
      RETURNING "id"`,
      [sha(String(state ?? '')), tenantId, userId, platform],
    );
    const rows = Array.isArray(used[0]) ? used[0] : used;
    if (!rows.length) {
      throw new BadRequestException(
        'That sign-in link has expired or was already used. Start connecting again.',
      );
    }
    if (!code) throw new BadRequestException('The platform sent nothing back.');
    if (!this.canConnect(platform)) {
      throw new ServiceUnavailableException({
        message: `${PLATFORM_NAMES[platform]} is not set up on Ally yet.`,
        errorCode: STORYPOT_ERROR.cannotConnect,
      });
    }
    let granted;
    try {
      granted = await this.real[platform].exchange(
        code,
        this.redirectUri(platform),
      );
    } catch (error) {
      // Class and platform code only. Never the code, never a token.
      this.logger.warn(
        `Storypot ${platform} connect failed: ${(error as Error).name} ${(error as { code?: string }).code ?? ''}`,
      );
      throw new BadRequestException(
        `${PLATFORM_NAMES[platform]} did not let us connect. Please try again.`,
      );
    }
    if (!granted.length) {
      throw new BadRequestException(
        `We found no ${PLATFORM_ACCOUNT_KINDS[platform]} you manage. Personal profiles cannot be connected.`,
      );
    }
    const key = storypotConfig.tokenKey();
    for (const account of granted.slice(0, MAX_ACCOUNTS)) {
      await this.assertRoom(tenantId);
      const values = {
        name: account.name.slice(0, 200),
        accessTokenEnc: await this.crypto.encrypt(
          account.tokens.accessToken,
          key,
        ),
        refreshTokenEnc: account.tokens.refreshToken
          ? await this.crypto.encrypt(account.tokens.refreshToken, key)
          : null,
        tokenExpiresAt: account.tokens.expiresAt ?? null,
        needsReconnect: false,
        scopes: account.scopes.slice(0, 400),
        connectedBy: userId,
        connectedAt: new Date(),
      };
      const existing = await this.accounts.findOne({
        where: {
          tenantId,
          platform,
          externalId: account.externalId,
          status: 'active',
        },
      });
      if (existing) {
        await this.accounts.update({ id: existing.id, tenantId }, values);
      } else {
        await this.accounts.insert({
          tenantId,
          platform,
          externalId: account.externalId,
          pretend: false,
          ...values,
        });
      }
    }
    return this.list(tenantId);
  }

  /**
   * Sample mode: a made-up account, so sharing can be tried with no platform set up. It
   * holds no token and can post nowhere. Not offered once the real platform is set up.
   */
  async addPretend(
    tenantId: string,
    userId: number,
    platform: StorypotPlatform,
    failsOnce: boolean,
  ) {
    if (this.canConnect(platform)) {
      throw new BadRequestException(
        `${PLATFORM_NAMES[platform]} is set up, so connect a real account.`,
      );
    }
    await this.assertRoom(tenantId);
    const externalId = `pretend-${randomBytes(4).toString('hex')}${failsOnce ? FLAKY_SUFFIX : ''}`;
    await this.accounts.insert({
      tenantId,
      platform,
      externalId,
      name: failsOnce
        ? `Pretend ${PLATFORM_ACCOUNT_KINDS[platform]} (fails once)`
        : `Pretend ${PLATFORM_ACCOUNT_KINDS[platform]}`,
      pretend: true,
      connectedBy: userId,
    });
    return this.list(tenantId);
  }

  /** Tokens for one call, decrypted in memory. Null when the account has none. */
  async tokens(account: StorypotSocialAccount): Promise<SocialTokens | null> {
    const row = await this.accounts
      .createQueryBuilder('a')
      .addSelect(['a.accessTokenEnc', 'a.refreshTokenEnc'])
      .where('a.id = :id AND a.tenant_id = :tenantId', {
        id: account.id,
        tenantId: account.tenantId,
      })
      .getOne();
    if (!row?.accessTokenEnc) return null;
    const key = storypotConfig.tokenKey();
    return {
      accessToken: await this.crypto.decrypt(row.accessTokenEnc, key),
      refreshToken: row.refreshTokenEnc
        ? await this.crypto.decrypt(row.refreshTokenEnc, key)
        : null,
      expiresAt: row.tokenExpiresAt ?? null,
    };
  }

  async owned(tenantId: string, id: string): Promise<StorypotSocialAccount> {
    const account = await this.accounts.findOne({
      where: { id, tenantId, status: 'active' },
    });
    if (!account) throw new NotFoundException('That account was not found.');
    return account;
  }

  async markNeedsReconnect(account: StorypotSocialAccount): Promise<void> {
    await this.accounts.update(
      { id: account.id, tenantId: account.tenantId },
      { needsReconnect: true },
    );
  }

  /**
   * Removes an account: asks the platform to forget the permission, deletes the tokens
   * here, and cancels this account's posts that have not gone out. The row stays, without
   * tokens, because past shares point at it.
   */
  async disconnect(tenantId: string, userId: number, id: string) {
    const account = await this.owned(tenantId, id);
    const going = await this.dataSource.query(
      `SELECT 1 FROM "storypot_share_posts" WHERE "account_id" = $1 AND "tenant_id" = $2 AND "status" = 'posting' LIMIT 1`,
      [id, tenantId],
    );
    if (going.length) {
      throw new ConflictException(
        'A post to this account is going out right now. Try again in a minute.',
      );
    }
    if (!account.pretend) {
      const tokens = await this.tokens(account).catch(() => null);
      if (tokens) {
        await this.real[account.platform].revoke(tokens).catch(() => {
          this.logger.warn(
            `Storypot ${account.platform} revoke did not succeed; tokens deleted here anyway`,
          );
        });
      }
    }
    await this.accounts.update(
      { id, tenantId },
      {
        status: 'disconnected',
        accessTokenEnc: null,
        refreshTokenEnc: null,
        tokenExpiresAt: null,
        disconnectedBy: userId,
        disconnectedAt: new Date(),
      },
    );
    await this.dataSource.query(
      `UPDATE "storypot_share_posts"
          SET "status" = 'cancelled', "error_plain" = 'The account was removed before this went out.', "updated_at" = now()
        WHERE "account_id" = $1 AND "tenant_id" = $2 AND "status" IN ('waiting', 'unknown')`,
      [id, tenantId],
    );
    return this.list(tenantId);
  }

  /** Runs hourly: new tokens for accounts whose token is about to expire; a warning when that fails. */
  async refreshDue(): Promise<void> {
    const due = await this.accounts
      .createQueryBuilder('a')
      .where(
        "a.status = 'active' AND a.pretend = false AND a.needs_reconnect = false",
      )
      .andWhere(
        'a.token_expires_at IS NOT NULL AND a.token_expires_at < :soon',
        {
          soon: new Date(Date.now() + REFRESH_AHEAD_MS),
        },
      )
      .take(50)
      .getMany();
    const key = storypotConfig.tokenKey();
    for (const account of due) {
      try {
        const tokens = await this.tokens(account);
        const fresh = tokens
          ? await this.real[account.platform].refresh(tokens)
          : null;
        if (!fresh) {
          // Cannot be renewed. It keeps working until it expires; the page warns meanwhile.
          if (account.tokenExpiresAt && account.tokenExpiresAt < new Date()) {
            await this.markNeedsReconnect(account);
          }
          continue;
        }
        await this.accounts.update(
          { id: account.id, tenantId: account.tenantId },
          {
            accessTokenEnc: await this.crypto.encrypt(fresh.accessToken, key),
            refreshTokenEnc: fresh.refreshToken
              ? await this.crypto.encrypt(fresh.refreshToken, key)
              : null,
            tokenExpiresAt: fresh.expiresAt ?? null,
          },
        );
      } catch (error) {
        this.logger.warn(
          `Storypot ${account.platform} token refresh failed: ${(error as Error).name}`,
        );
      }
    }
    await this.states
      .createQueryBuilder()
      .delete()
      .where('expires_at < :old', { old: new Date(Date.now() - 86_400_000) })
      .execute();
  }
}
