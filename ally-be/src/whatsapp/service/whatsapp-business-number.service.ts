import { randomBytes } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Connector } from 'src/chatbot/entity/connector.entity';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ConnectorService } from 'src/chatbot/service/connector.service';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { AppConfigService } from 'src/config/config.service';
import { LoggerService } from 'src/logger/logger.service';
import { Tenant } from 'src/tenant/entity/tenant.entity';
import { WaBusinessNumber } from '../entity/wa-business-number.entity';
import {
  WaBusinessNumberSource,
  WaBusinessNumberStatus,
} from '../enum/whatsapp.enum';
import {
  GupshupOwnAuthKind,
  WaNumberCredentials,
  WaProviderName,
  WHATSAPP_PROVIDER,
  WhatsAppConnectionCheck,
  WhatsAppProvider,
  isGupshupProvider,
} from '../type/whatsapp-provider.interface';
import { GupshupPartnerClient } from '../provider/gupshup-partner.client';
import {
  GupshupOwnAuthService,
  GupshupOwnHolder,
} from '../provider/gupshup-own-auth.service';
import { GupshupSelfServeClient } from '../provider/gupshup-self-serve.client';
import { SlackService } from 'src/notification/service/slack.service';
import { WA_G2_COPY } from '../wa-g2-copy';
import { WhatsAppCredentialCipherService } from './whatsapp-credential-cipher.service';

/** WA-G2: Ally admins hear about a Customer Secret this long before it expires. */
export const GUPSHUP_SECRET_WARN_MS = 14 * 24 * 60 * 60 * 1000;

const CREDS_CACHE_TTL_MS = 60_000;

/**
 * The number an inbound message was sent to, with what the pipeline needs to answer it.
 *
 * `id` and `connectorId` are null for the env-configured platform number, which has no row: the
 * bot that answers it is the `platformChatbotId` in the default settings.
 */
export interface ResolvedWaNumber {
  id: string | null;
  tenantId: string | null;
  connectorId: string | null;
  creds: WaNumberCredentials;
}

/** What the admin screen sees. Never the token or the app secret. */
export interface WaBusinessNumberView {
  id: string;
  connectorId: string | null;
  /** The bot the number answers for, if it is bound to one. */
  chatbotId: string | null;
  chatbotName: string | null;
  /** The organisation that connected it, for numbers connected before chatbots. */
  tenantId: string | null;
  tenantName: string | null;
  phoneNumberId: string;
  wabaId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  source: WaBusinessNumberSource;
  /** WA-G: which provider the number is on (WA-G2: 'gupshup_own'). */
  provider: WaProviderName;
  /** WA-G2: how Ally signs in to their own Gupshup account (never the key itself). */
  gupshupAuth: GupshupOwnAuthKind | null;
  /** WA-G2: when that Customer Secret expires. */
  gupshupSecretExpiresAt: Date | null;
  status: WaBusinessNumberStatus;
  lastCheckedAt: Date | null;
  lastError: string | null;
  /** Where the number's Meta app must send webhooks. Manual numbers only. */
  callbackUrl: string | null;
  verifyToken: string | null;
  hasAppSecret: boolean;
  /** When the number last received a message — the proof the whole setup works end to end. */
  lastInboundAt: Date | null;
  createdAt: Date;
}

export interface ConnectManualInput {
  /** Bind to this bot straight away (its owners may do this); none leaves the number free. */
  chatbotId?: string | null;
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
  appSecret: string;
}

/**
 * WhatsApp numbers — the WhatsApp connector's own store: connecting, checking, and finding the
 * right one for a webhook.
 *
 * Each number belongs to a connector, and access follows the bot the connector serves: a bot's
 * owners manage its number, platform admins manage every number including free ones, and a number
 * the caller cannot see answers exactly like one that does not exist.
 */
@Injectable()
export class WhatsAppBusinessNumberService {
  private readonly logger = LoggerService.getInstance(
    WhatsAppBusinessNumberService.name,
  );
  private readonly credsCache = new Map<
    string,
    { creds: WaNumberCredentials; expiresAt: number }
  >();

  constructor(
    @InjectRepository(WaBusinessNumber)
    private readonly numberRepository: Repository<WaBusinessNumber>,
    @InjectRepository(Tenant)
    private readonly tenantRepository: Repository<Tenant>,
    @Inject(WHATSAPP_PROVIDER)
    private readonly provider: WhatsAppProvider,
    @InjectRepository(Connector)
    private readonly connectorRepository: Repository<Connector>,
    private readonly cipher: WhatsAppCredentialCipherService,
    private readonly access: ChatbotAccessService,
    private readonly connectors: ConnectorService,
    private readonly config: AppConfigService,
    // WA-G: removes a Gupshup number's webhook subscription when it is disconnected.
    @Optional() private readonly gupshup?: GupshupPartnerClient,
    // WA-G2: an organisation's own Gupshup account (its key or Customer Secret).
    @Optional() private readonly ownAuth?: GupshupOwnAuthService,
    @Optional() private readonly selfServe?: GupshupSelfServeClient,
    // WA-G2: tells Ally admins a Customer Secret is about to expire.
    @Optional() private readonly slack?: SlackService,
  ) {}

  // ───────────────────────────────────────────────────────────── message path

  /** The env-configured platform number, as a resolved number. */
  platformNumber(): ResolvedWaNumber {
    const { phoneNumberId, accessToken, businessAccountId } =
      this.config.whatsapp;
    return {
      id: null,
      tenantId: null,
      connectorId: null,
      creds: { phoneNumberId, accessToken, businessAccountId },
    };
  }

  /**
   * Which number a message on the SHARED webhook was sent to.
   *
   * The env number first, so a platform number that also has a row by mistake keeps behaving as
   * the platform's. Only Embedded Signup numbers live on Ally's app and arrive here; a MANUAL
   * number's webhooks come through its own URL, and a payload claiming one on the shared path is
   * not answered — its signature was checked with the wrong app's secret.
   */
  async resolveForSharedWebhook(
    phoneNumberId: string | undefined,
  ): Promise<ResolvedWaNumber | null> {
    const envId = this.config.whatsapp.phoneNumberId;
    if (!phoneNumberId || phoneNumberId === envId) {
      return envId || !phoneNumberId ? this.platformNumber() : null;
    }
    const row = await this.numberRepository.findOne({
      where: {
        phoneNumberId,
        source: WaBusinessNumberSource.EMBEDDED_SIGNUP,
        deletedAt: IsNull(),
      },
    });
    return row ? this.toResolved(row) : null;
  }

  /** Resolve a number for a queued message. The webhook already decided it may be answered. */
  async resolveForInbound(
    phoneNumberId: string | undefined,
  ): Promise<ResolvedWaNumber | null> {
    if (
      !phoneNumberId ||
      phoneNumberId === this.config.whatsapp.phoneNumberId
    ) {
      return this.platformNumber();
    }
    const row = await this.numberRepository.findOne({
      where: { phoneNumberId, deletedAt: IsNull() },
    });
    return row ? this.toResolved(row) : null;
  }

  /**
   * Credentials to reply with, for a contact's number. Cached briefly per process: a reply path
   * sends up to three times per message and the decrypt is not free. A disconnect clears this
   * process's entry at once; other instances follow within the TTL.
   */
  async credentialsFor(
    businessNumberId: string | null | undefined,
  ): Promise<WaNumberCredentials | null> {
    if (!businessNumberId) return this.platformNumber().creds;
    const cached = this.credsCache.get(businessNumberId);
    if (cached && cached.expiresAt > Date.now()) return cached.creds;
    const row = await this.numberRepository.findOne({
      where: { id: businessNumberId, deletedAt: IsNull() },
    });
    if (!row) {
      this.credsCache.delete(businessNumberId);
      return null;
    }
    const { creds } = await this.toResolved(row);
    this.credsCache.set(businessNumberId, {
      creds,
      expiresAt: Date.now() + CREDS_CACHE_TTL_MS,
    });
    return creds;
  }

  /** The live manual number that owns a per-number webhook URL. */
  async findByWebhookKey(webhookKey: string): Promise<WaBusinessNumber | null> {
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(webhookKey)) return null;
    return this.numberRepository.findOne({
      where: { webhookKey, deletedAt: IsNull() },
    });
  }

  /**
   * WA-G2: Gupshup sent our secret header to an own-account number for the first time: from now
   * on its webhook requires it.
   */
  async markWebhookHeaderSeen(id: string): Promise<void> {
    await this.numberRepository
      .createQueryBuilder()
      .update(WaBusinessNumber)
      .set({ webhookHeaderSeenAt: () => 'now()' })
      .where('id = :id AND webhook_header_seen_at IS NULL', { id })
      .execute();
  }

  async appSecretFor(row: WaBusinessNumber): Promise<string | undefined> {
    return row.appSecretEnc
      ? this.cipher.decrypt(row.appSecretEnc, 'app secret')
      : undefined;
  }

  /** Meta completed the handshake on this number's URL — the setup step we cannot check ourselves. */
  async markWebhookVerified(row: WaBusinessNumber): Promise<void> {
    if (row.status === WaBusinessNumberStatus.AWAITING_WEBHOOK) {
      await this.numberRepository.update(
        { id: row.id },
        { status: WaBusinessNumberStatus.CONNECTED, lastError: null },
      );
      if (row.connectorId) {
        await this.connectors.setStatus(
          row.connectorId,
          WaBusinessNumberStatus.CONNECTED,
        );
      }
      this.logger.info(`WhatsApp number ${row.id} webhook verified by Meta`);
    }
  }

  private async toResolved(row: WaBusinessNumber): Promise<ResolvedWaNumber> {
    if (row.provider === 'gupshup_own') {
      // WA-G2: the key as it is, or today's token from the Customer Secret.
      const auth = await this.ownAuthFor(row);
      return {
        id: row.id,
        tenantId: row.tenantId ?? null,
        connectorId: row.connectorId ?? null,
        creds: {
          phoneNumberId: row.phoneNumberId,
          businessAccountId: row.wabaId,
          accessToken: auth.value,
          provider: 'gupshup_own',
          appId: row.gupshupAppId ?? undefined,
          gupshupAuth: auth.kind,
        },
      };
    }
    return {
      id: row.id,
      tenantId: row.tenantId ?? null,
      connectorId: row.connectorId ?? null,
      creds: {
        phoneNumberId: row.phoneNumberId,
        businessAccountId: row.wabaId,
        accessToken: await this.cipher.decrypt(
          row.accessTokenEnc,
          'access token',
        ),
        // WA-G: only a Gupshup number says so; a Meta number's credentials are exactly as before.
        ...(row.provider === 'gupshup'
          ? {
              provider: 'gupshup' as const,
              appId: row.gupshupAppId ?? undefined,
            }
          : {}),
      },
    };
  }

  /**
   * WA-G (brief §3): the Gupshup wallet's balance, through one of its numbers, for Ally admins.
   * Null for a Meta number, or when Gupshup doesn't answer.
   */
  async gupshupWallet(
    id: string,
  ): Promise<{ currency: string; balance: number } | null> {
    await this.access.assertPlatformAdmin();
    const row = await this.numberRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });
    if (
      !row ||
      row.provider !== 'gupshup' ||
      !row.gupshupAppId ||
      !this.gupshup
    ) {
      return null;
    }
    try {
      const token = await this.cipher.decrypt(
        row.accessTokenEnc,
        'access token',
      );
      return await this.gupshup.walletBalance(row.gupshupAppId, token);
    } catch (error) {
      this.logger.warn(
        `Gupshup wallet not read for WhatsApp number ${row.id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return null;
    }
  }

  /** WA-G: the secret a Gupshup number's callbacks must carry. Undefined fails the webhook closed. */
  async webhookSecretFor(row: WaBusinessNumber): Promise<string | undefined> {
    return row.webhookSecretEnc
      ? this.cipher.decrypt(row.webhookSecretEnc, 'webhook secret')
      : undefined;
  }

  /**
   * WA-G: connect a number that went live through Gupshup's sign-up, as a new WhatsApp connector
   * on the setup's assistant. Called by the guided setup when the number's first message arrives
   * (the only place Meta's phone number id is given), never from a request: the setup already
   * checked the owner when it started. The app token and webhook secret come encrypted from the
   * setup and are stored as they are.
   */
  async connectGupshup(input: {
    chatbotId: string;
    phoneNumberId: string;
    wabaId: string;
    gupshupAppId: string;
    appTokenEnc: string;
    webhookKey: string;
    webhookSecretEnc: string;
    displayPhoneNumber: string | null;
    verifiedName: string | null;
    createdBy: number;
    /** WA-G2: Ally's own subscription on the app, so a disconnect removes only that one. */
    subscriptionId?: string | null;
    /**
     * WA-G2: a number on the organisation's own account. `appTokenEnc` is then their API key or
     * Customer Secret, encrypted.
     */
    own?: {
      auth: GupshupOwnAuthKind;
      secretExpiresAt: Date | null;
      tokenEnc: string | null;
      tokenExpiresAt: Date | null;
    } | null;
  }): Promise<WaBusinessNumber> {
    const claimed = await this.numberRepository.findOne({
      where: { phoneNumberId: input.phoneNumberId, deletedAt: IsNull() },
    });
    if (claimed) {
      throw new ConflictException('That WhatsApp number is already connected.');
    }
    const connector = await this.connectors.create({
      type: 'whatsapp',
      name: `WhatsApp ${input.displayPhoneNumber ?? input.phoneNumberId}`,
      chatbotId: input.chatbotId,
      status: WaBusinessNumberStatus.CONNECTED,
    });
    const row = await this.numberRepository.save(
      this.numberRepository.create({
        tenantId: null,
        connectorId: connector.id,
        phoneNumberId: input.phoneNumberId,
        wabaId: input.wabaId,
        displayPhoneNumber: input.displayPhoneNumber,
        verifiedName: input.verifiedName,
        accessTokenEnc: input.appTokenEnc,
        appSecretEnc: null,
        provider: input.own ? 'gupshup_own' : 'gupshup',
        gupshupAppId: input.gupshupAppId,
        webhookSecretEnc: input.webhookSecretEnc,
        gupshupSubscriptionId: input.subscriptionId ?? null,
        gupshupAuth: input.own?.auth ?? null,
        gupshupSecretExpiresAt: input.own?.secretExpiresAt ?? null,
        gupshupTokenEnc: input.own?.tokenEnc ?? null,
        gupshupTokenExpiresAt: input.own?.tokenExpiresAt ?? null,
        webhookKey: input.webhookKey,
        // Unused on Gupshup (no handshake), but the column is required.
        verifyToken: randomBytes(24).toString('hex'),
        source: WaBusinessNumberSource.GUPSHUP,
        status: WaBusinessNumberStatus.CONNECTED,
        lastCheckedAt: new Date(),
        lastError: null,
        createdBy: input.createdBy,
        updatedBy: input.createdBy,
      }),
    );
    this.logger.info(
      `WhatsApp number ${row.id} connected through Gupshup${input.own ? " (the organisation's own account)" : ''} as connector ${connector.id} ` +
        `for chatbot ${input.chatbotId}`,
    );
    return row;
  }

  // ───────────────────────────────────────────────────────────── admin

  /**
   * One bot's numbers (any member of it), or every number including free ones (platform admins).
   */
  async list(chatbotId?: string): Promise<WaBusinessNumberView[]> {
    let connectorIds: string[] | null = null;
    if (chatbotId) {
      await this.access.assert(chatbotId, ChatbotMemberRole.VIEWER);
      const rows = await this.connectorRepository.find({
        where: { chatbotId, type: 'whatsapp', deletedAt: IsNull() },
        select: ['id'],
      });
      connectorIds = rows.map((r) => r.id);
      if (!connectorIds.length) return [];
    } else {
      await this.access.assertPlatformAdmin();
    }
    const rows = await this.numberRepository.find({
      where: {
        deletedAt: IsNull(),
        ...(connectorIds ? { connectorId: In(connectorIds) } : {}),
      },
      order: { createdAt: 'ASC' },
    });
    return this.toViews(rows);
  }

  /** By connector, for the connector type's summaries. */
  async findByConnectorIds(
    connectorIds: string[],
  ): Promise<WaBusinessNumber[]> {
    if (!connectorIds.length) return [];
    return this.numberRepository.find({
      where: { connectorId: In(connectorIds), deletedAt: IsNull() },
    });
  }

  async lastInboundAt(numberIds: string[]): Promise<Map<string, Date>> {
    if (!numberIds.length) return new Map();
    const rows = await this.numberRepository.manager.query<
      { number_id: string; last_at: Date }[]
    >(
      `SELECT c.business_number_id AS number_id, MAX(m."createdAt") AS last_at
         FROM wa_messages m
         JOIN wa_contacts c ON c.id = m.contact_id
        WHERE m.direction = 'inbound' AND c.business_number_id = ANY($1::uuid[])
        GROUP BY 1`,
      [numberIds],
    );
    return new Map(rows.map((r) => [r.number_id, r.last_at]));
  }

  /**
   * Connect a number from a Meta app, as a new WhatsApp connector.
   *
   * Checked against Meta BEFORE anything is stored: a typo'd id or a 24-hour token that has
   * already expired is far easier to fix in the form than as a row that silently never answers.
   * With `chatbotId` the connector is bound to that bot (its owners may do this); without, it is a
   * free number only platform admins can see until it is given to a bot.
   */
  async connectManual(
    input: ConnectManualInput,
  ): Promise<WaBusinessNumberView> {
    if (input.chatbotId) {
      await this.access.assert(input.chatbotId, ChatbotMemberRole.OWNER);
      // MD1 (D3): refused before Meta is asked anything.
      await this.connectors.refuseCareTeam(input.chatbotId);
    } else {
      await this.access.assertPlatformAdmin();
    }
    if (!this.cipher.configured) {
      throw new BadRequestException(
        'WhatsApp credential encryption is not configured on the server (WHATSAPP_CREDENTIALS_ENCRYPTION_KEY).',
      );
    }

    const phoneNumberId = input.phoneNumberId.trim();
    const wabaId = input.wabaId.trim();
    const accessToken = input.accessToken.trim();
    const appSecret = input.appSecret.trim();

    if (phoneNumberId === this.config.whatsapp.phoneNumberId) {
      throw new ConflictException(
        "That is the platform number configured on the server; it is already answered by the platform's chatbot.",
      );
    }
    const claimed = await this.numberRepository.findOne({
      where: { phoneNumberId, deletedAt: IsNull() },
    });
    if (claimed) {
      throw new ConflictException(
        'That WhatsApp number is already connected. Add it to this chatbot from Channels instead.',
      );
    }

    const check = await this.checkWith({
      phoneNumberId,
      businessAccountId: wabaId,
      accessToken,
    });
    if (!check.ok) {
      throw new BadRequestException(
        `Meta did not accept these details: ${check.error ?? 'unknown error'}`,
      );
    }

    const display = check.phoneNumber?.displayPhoneNumber ?? null;
    const connector = await this.connectors.create({
      type: 'whatsapp',
      name: `WhatsApp ${display ?? phoneNumberId}`,
      chatbotId: input.chatbotId ?? null,
      status: WaBusinessNumberStatus.AWAITING_WEBHOOK,
    });

    const userId = Number(ExecutionManager.getUserId() ?? 0);
    const row = await this.numberRepository.save(
      this.numberRepository.create({
        tenantId: null,
        connectorId: connector.id,
        phoneNumberId,
        wabaId,
        displayPhoneNumber: display,
        verifiedName: check.phoneNumber?.verifiedName ?? null,
        accessTokenEnc: await this.cipher.encrypt(accessToken),
        appSecretEnc: await this.cipher.encrypt(appSecret),
        webhookKey: randomBytes(24).toString('base64url'),
        verifyToken: randomBytes(24).toString('hex'),
        source: WaBusinessNumberSource.MANUAL,
        status: WaBusinessNumberStatus.AWAITING_WEBHOOK,
        lastCheckedAt: new Date(),
        lastError: null,
        createdBy: userId,
        updatedBy: userId,
      }),
    );
    this.logger.info(
      `WhatsApp number ${row.id} connected as connector ${connector.id}` +
        (input.chatbotId ? ` for chatbot ${input.chatbotId}` : ''),
    );
    return this.view(row.id);
  }

  async get(id: string): Promise<WaBusinessNumberView> {
    const row = await this.getInScope(id, ChatbotMemberRole.VIEWER);
    return this.view(row.id);
  }

  /** Re-check with Meta and record the result on the row. */
  async check(id: string): Promise<{
    number: WaBusinessNumberView;
    check: WhatsAppConnectionCheck;
  }> {
    const row = await this.getInScope(id, ChatbotMemberRole.OWNER);
    const resolved = await this.toResolved(row).catch(() => null);
    const check: WhatsAppConnectionCheck = resolved
      ? await this.checkWith(resolved.creds)
      : {
          ok: false,
          error:
            'The stored access token cannot be read. Disconnect and connect the number again.',
          subscribedApps: null,
        };

    const patch: Partial<WaBusinessNumber> = {
      lastCheckedAt: new Date(),
      lastError: check.ok ? null : (check.error ?? 'unknown error'),
      updatedBy: Number(ExecutionManager.getUserId() ?? 0),
    };
    if (check.ok) {
      patch.displayPhoneNumber =
        check.phoneNumber?.displayPhoneNumber ?? row.displayPhoneNumber;
      patch.verifiedName = check.phoneNumber?.verifiedName ?? row.verifiedName;
      if (row.status === WaBusinessNumberStatus.ERROR) {
        patch.status = WaBusinessNumberStatus.CONNECTED;
      }
    } else {
      patch.status = WaBusinessNumberStatus.ERROR;
    }
    await this.numberRepository.update({ id: row.id }, patch);
    if (row.connectorId && patch.status) {
      await this.connectors.setStatus(row.connectorId, patch.status);
    }
    return { number: await this.view(row.id), check };
  }

  /** Subscribe the token's app to the number's WhatsApp account, so Meta delivers messages. */
  async subscribe(id: string): Promise<WaBusinessNumberView> {
    const row = await this.getInScope(id, ChatbotMemberRole.OWNER);
    const { creds } = await this.toResolved(row);
    if (!this.provider.subscribeApp) {
      throw new BadRequestException('This provider has no subscription step.');
    }
    await this.provider.subscribeApp(creds);
    return this.view(row.id);
  }

  /**
   * Disconnect through the connector, so the generic record and the number go together. A number
   * from before connectors (no connector) is wiped directly.
   */
  /**
   * Platform admins may disconnect any number, including one on an assistant they aren't on
   * (Assistants admin → Channels & numbers). Anyone else must own the number's assistant.
   */
  async disconnect(id: string): Promise<void> {
    const row = (await this.access.isPlatformAdmin())
      ? await this.numberRepository.findOne({
          where: { id, deletedAt: IsNull() },
        })
      : await this.getInScope(id, ChatbotMemberRole.OWNER);
    if (!row) throw new NotFoundException('WhatsApp number not found');
    if (row.connectorId) {
      await this.connectors.disconnect(row.connectorId, {
        platformAdminMayAct: true,
      });
    } else {
      await this.wipe(row);
    }
  }

  /** The WhatsApp side of a disconnect: credentials wiped, not merely hidden. */
  async wipeForConnector(connectorId: string): Promise<void> {
    const row = await this.numberRepository.findOne({
      where: { connectorId, deletedAt: IsNull() },
    });
    if (row) await this.wipe(row);
  }

  /** The row stays (soft-deleted) so the log can still say which number a thread came in on. */
  private async wipe(row: WaBusinessNumber): Promise<void> {
    if (isGupshupProvider(row.provider)) await this.unsubscribeGupshup(row);
    await this.numberRepository.update(
      { id: row.id },
      {
        accessTokenEnc: '',
        appSecretEnc: null,
        // WA-G: without its secret, a Gupshup number's webhook refuses everything. WA-G2: the
        // minted token goes too; an own-account number's URL key dies with the soft delete.
        ...(isGupshupProvider(row.provider)
          ? { webhookSecretEnc: null, gupshupTokenEnc: null }
          : {}),
        updatedBy: Number(ExecutionManager.getUserId() ?? 0),
      },
    );
    await this.numberRepository.softDelete({ id: row.id });
    this.credsCache.delete(row.id);
    this.logger.info(`WhatsApp number ${row.id} disconnected`);
  }

  /**
   * WA-G: stop Gupshup calling us for a disconnected number. Best effort: the secret is wiped
   * either way, so anything Gupshup still sends is refused.
   *
   * WA-G2: only Ally's own subscription, by its id. The app may also feed the organisation's
   * other systems (a CRM, another bot), so its other subscriptions are never touched. A number
   * with no recorded id (connected before WA-G2) removes nothing and says so: Ally removes it by
   * hand in Gupshup.
   */
  private async unsubscribeGupshup(row: WaBusinessNumber): Promise<void> {
    if (!row.gupshupAppId || !row.accessTokenEnc) return;
    if (!row.gupshupSubscriptionId) {
      this.logger.warn(
        `Gupshup subscription not removed for WhatsApp number ${row.id}: its id was never ` +
          `recorded. Remove Ally's webhook on app ${row.gupshupAppId} by hand.`,
      );
      return;
    }
    try {
      if (row.provider === 'gupshup_own') {
        if (!this.selfServe) return;
        await this.selfServe.deleteSubscription(
          row.gupshupAppId,
          await this.ownAuthFor(row),
          row.gupshupSubscriptionId,
        );
        return;
      }
      if (!this.gupshup) return;
      const token = await this.cipher.decrypt(
        row.accessTokenEnc,
        'access token',
      );
      await this.gupshup.deleteSubscription(
        row.gupshupAppId,
        token,
        row.gupshupSubscriptionId,
      );
    } catch (error) {
      this.logger.warn(
        `Gupshup subscription not removed for WhatsApp number ${row.id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /**
   * WA-G2: the owner replaces the key or Customer Secret of a number on their own Gupshup account
   * (a new secret before the old one expires, or the move off API keys before 31 March 2027).
   *
   * Gupshup keeps one Customer Secret per account, so every number connected from that same
   * account is updated at once (approved 4 Dec): the numbers holding the same credential as this
   * one. The new credential is checked with Gupshup on each number's own app first; this number
   * changes only if Gupshup accepts it (nothing changes otherwise), and another number only if
   * Gupshup accepts it for that number's app too. Returns this number's view.
   */
  async replaceGupshupCredential(
    id: string,
    input: {
      kind: GupshupOwnAuthKind;
      value: string;
      expiresOn?: string | null;
    },
  ): Promise<WaBusinessNumberView> {
    const row = (await this.access.isPlatformAdmin())
      ? await this.numberRepository.findOne({
          where: { id, deletedAt: IsNull() },
        })
      : await this.getInScope(id, ChatbotMemberRole.OWNER);
    if (!row) throw new NotFoundException('WhatsApp number not found');
    if (row.provider !== 'gupshup_own' || !row.gupshupAppId || !this.ownAuth) {
      throw new BadRequestException({ errorCode: 'gupshup_own_not_own' });
    }
    const expiresAt = secretExpiry(input.kind, input.expiresOn);
    // This number first: a refusal is the owner's error, and nothing changes.
    const { minted } = await this.ownAuth.verify(
      row.gupshupAppId,
      input.kind,
      input.value,
    );
    await this.storeGupshupCredential(row, input, expiresAt, minted);

    const siblings = await this.sameGupshupAccount(row);
    let updated = 1;
    for (const sibling of siblings) {
      try {
        const checked = await this.ownAuth.verify(
          sibling.gupshupAppId!,
          input.kind,
          input.value,
        );
        await this.storeGupshupCredential(
          sibling,
          input,
          expiresAt,
          checked.minted,
        );
        updated += 1;
      } catch {
        this.logger.warn(
          `WhatsApp number ${sibling.id} shared number ${row.id}'s Gupshup credential, but Gupshup ` +
            `refused the new one for its app; it was left as it was.`,
        );
      }
    }
    this.logger.info(
      `Gupshup ${input.kind === 'customer_secret' ? 'Customer Secret' : 'API key'} replaced on ` +
        `${updated} WhatsApp number(s) from number ${row.id}'s account`,
    );
    return this.view(row.id);
  }

  /**
   * WA-G2: the other live own-account numbers connected from the same Gupshup account as this
   * one: those holding the same credential (one Customer Secret, or one account key, per account).
   */
  private async sameGupshupAccount(
    row: WaBusinessNumber,
  ): Promise<WaBusinessNumber[]> {
    const others = (
      await this.numberRepository.find({
        where: { provider: 'gupshup_own', deletedAt: IsNull() },
      })
    ).filter(
      (other) =>
        other.id !== row.id &&
        other.gupshupAppId &&
        other.gupshupAuth === row.gupshupAuth &&
        other.accessTokenEnc,
    );
    if (!others.length || !row.accessTokenEnc) return [];
    const mine = await this.cipher.decrypt(
      row.accessTokenEnc,
      'Gupshup credential',
    );
    const out: WaBusinessNumber[] = [];
    for (const other of others) {
      const theirs = await this.cipher
        .decrypt(other.accessTokenEnc, 'Gupshup credential')
        .catch(() => null);
      if (theirs !== null && theirs === mine) out.push(other);
    }
    return out;
  }

  /** WA-G2: one number's new credential, encrypted, with its token and the secret's date. */
  private async storeGupshupCredential(
    row: WaBusinessNumber,
    input: { kind: GupshupOwnAuthKind; value: string },
    expiresAt: Date | null,
    minted: { token: string; expiresAt: Date } | null,
  ): Promise<void> {
    await this.numberRepository.update(
      { id: row.id },
      {
        accessTokenEnc: await this.cipher.encrypt(input.value),
        gupshupAuth: input.kind,
        gupshupSecretExpiresAt: expiresAt,
        gupshupSecretAlert: null,
        gupshupTokenEnc: minted
          ? await this.cipher.encrypt(minted.token)
          : null,
        gupshupTokenExpiresAt: minted?.expiresAt ?? null,
        lastError: null,
        updatedBy: Number(ExecutionManager.getUserId() ?? 0),
      },
    );
    this.credsCache.delete(row.id);
  }

  /**
   * WA-G2: tell Ally admins (Slack) about Customer Secrets that expire within 14 days, and again
   * when one has expired. Each alert goes once per secret (`gupshupSecretAlert`; replacing the
   * secret clears it). Run daily. Returns how many alerts went out.
   */
  async alertGupshupSecretExpiry(now = new Date()): Promise<number> {
    const rows: {
      id: string;
      display_phone_number: string | null;
      gupshup_secret_expires_at: Date;
      gupshup_secret_alert: string | null;
      chatbot_name: string | null;
    }[] = await this.numberRepository.query(
      `SELECT n.id, n.display_phone_number, n.gupshup_secret_expires_at,
              n.gupshup_secret_alert, b.name AS chatbot_name
         FROM wa_business_numbers n
         LEFT JOIN connectors c ON c.id = n.connector_id
         LEFT JOIN chatbots b ON b.id = c.chatbot_id
        WHERE n."deletedAt" IS NULL
          AND n.provider = 'gupshup_own'
          AND n.gupshup_auth = 'customer_secret'
          AND n.gupshup_secret_expires_at IS NOT NULL
          AND n.gupshup_secret_expires_at <= $1
          AND n.gupshup_secret_alert IS DISTINCT FROM 'expired'`,
      [new Date(now.getTime() + GUPSHUP_SECRET_WARN_MS)],
    );
    let sent = 0;
    for (const row of rows) {
      const expired = new Date(row.gupshup_secret_expires_at) <= now;
      const alert = expired ? 'expired' : 'expiring';
      if (row.gupshup_secret_alert === alert) continue;
      const text = (
        expired ? WA_G2_COPY.secretExpired : WA_G2_COPY.secretExpiring
      )
        .replace('{assistant}', row.chatbot_name ?? 'an assistant')
        .replace('{number}', row.display_phone_number ?? row.id)
        .replace(
          '{date}',
          new Date(row.gupshup_secret_expires_at).toISOString().slice(0, 10),
        );
      try {
        await this.slack?.sendMessage(text);
        await this.numberRepository.update(
          { id: row.id },
          { gupshupSecretAlert: alert },
        );
        sent += 1;
      } catch (error) {
        this.logger.warn(
          `Gupshup secret alert not sent for WhatsApp number ${row.id}: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }
    return sent;
  }

  /** WA-G2: how an own-account number's calls are signed (a minted token for a secret). */
  private async ownAuthFor(row: WaBusinessNumber) {
    if (!this.ownAuth || !row.gupshupAppId || !row.gupshupAuth) {
      throw new Error(
        "This WhatsApp number's Gupshup account isn't set up (no app or credential).",
      );
    }
    const holder: GupshupOwnHolder = {
      table: 'wa_business_numbers',
      id: row.id,
      appId: row.gupshupAppId,
      kind: row.gupshupAuth,
      credentialEnc: row.accessTokenEnc,
      tokenEnc: row.gupshupTokenEnc ?? null,
      tokenExpiresAt: row.gupshupTokenExpiresAt ?? null,
    };
    return this.ownAuth.authFor(holder);
  }

  private async checkWith(
    creds: WaNumberCredentials,
  ): Promise<WhatsAppConnectionCheck> {
    if (!this.provider.checkConnection) {
      return { ok: true, subscribedApps: null };
    }
    return this.provider.checkConnection(creds);
  }

  private async getInScope(
    id: string,
    minRole: ChatbotMemberRole,
  ): Promise<WaBusinessNumber> {
    const row = await this.numberRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });
    if (!row) throw new NotFoundException('WhatsApp number not found');
    if (row.connectorId) {
      await this.connectors.getVisible(row.connectorId, minRole).catch(() => {
        throw new NotFoundException('WhatsApp number not found');
      });
    } else if (!(await this.access.isPlatformAdmin())) {
      throw new NotFoundException('WhatsApp number not found');
    }
    return row;
  }

  private async view(id: string): Promise<WaBusinessNumberView> {
    const row = await this.numberRepository.findOneOrFail({ where: { id } });
    return (await this.toViews([row]))[0];
  }

  private async toViews(
    rows: WaBusinessNumber[],
  ): Promise<WaBusinessNumberView[]> {
    const connectorIds = rows
      .map((r) => r.connectorId)
      .filter(Boolean) as string[];
    const [tenantNames, lastInbound, connectorRows] = await Promise.all([
      this.tenantNames(rows.map((r) => r.tenantId).filter(Boolean) as string[]),
      this.lastInboundAt(rows.map((r) => r.id)),
      connectorIds.length
        ? this.connectorRepository.find({
            where: { id: In(connectorIds) },
            select: ['id', 'chatbotId'],
          })
        : Promise.resolve([] as Connector[]),
    ]);
    const botByConnector = new Map(
      connectorRows.map((c) => [c.id, c.chatbotId ?? null]),
    );
    const botIds = [
      ...new Set([...botByConnector.values()].filter(Boolean)),
    ] as string[];
    const botNames = new Map<string, string>(
      botIds.length
        ? (
            await this.numberRepository.manager.query<
              { id: string; name: string }[]
            >(`SELECT id, name FROM chatbots WHERE id = ANY($1::uuid[])`, [
              botIds,
            ])
          ).map((b) => [b.id, b.name])
        : [],
    );
    return rows.map((row) => {
      const chatbotId = row.connectorId
        ? (botByConnector.get(row.connectorId) ?? null)
        : null;
      return {
        ...this.toView(row),
        chatbotId,
        chatbotName: chatbotId ? (botNames.get(chatbotId) ?? null) : null,
        tenantName: row.tenantId
          ? (tenantNames.get(row.tenantId) ?? null)
          : null,
        lastInboundAt: lastInbound.get(row.id) ?? null,
      };
    });
  }

  private async tenantNames(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Map();
    const tenants = await this.tenantRepository.find({
      where: { id: In(unique) },
      select: ['id', 'name'],
    });
    return new Map(tenants.map((t) => [String(t.id), t.name]));
  }

  private toView(row: WaBusinessNumber): WaBusinessNumberView {
    const manual = row.source === WaBusinessNumberSource.MANUAL;
    const base = (this.config.api.baseUrl ?? '').replace(/\/$/, '');
    return {
      id: row.id,
      connectorId: row.connectorId ?? null,
      chatbotId: null,
      chatbotName: null,
      tenantId: row.tenantId ?? null,
      tenantName: null,
      phoneNumberId: row.phoneNumberId,
      wabaId: row.wabaId,
      displayPhoneNumber: row.displayPhoneNumber ?? null,
      verifiedName: row.verifiedName ?? null,
      source: row.source,
      provider: row.provider ?? 'meta',
      gupshupAuth: row.gupshupAuth ?? null,
      gupshupSecretExpiresAt: row.gupshupSecretExpiresAt ?? null,
      status: row.status,
      lastCheckedAt: row.lastCheckedAt ?? null,
      lastError: row.lastError ?? null,
      callbackUrl: manual
        ? `${base}/api/v1/webhook/whatsapp/${row.webhookKey}`
        : null,
      verifyToken: manual ? row.verifyToken : null,
      hasAppSecret: Boolean(row.appSecretEnc),
      lastInboundAt: null,
      createdAt: row.createdAt,
    };
  }
}

/**
 * WA-G2: a Customer Secret's expiry date, as the owner typed it (YYYY-MM-DD, the end of that day
 * in UTC). Required for a secret and after today; ignored for an API key.
 */
export function secretExpiry(
  kind: GupshupOwnAuthKind,
  expiresOn: string | null | undefined,
  now = new Date(),
): Date | null {
  if (kind !== 'customer_secret') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
    String(expiresOn ?? '').trim(),
  );
  const date = match
    ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3], 23, 59, 59))
    : null;
  if (!date || Number.isNaN(date.getTime())) {
    throw new BadRequestException({ errorCode: 'gupshup_own_expiry' });
  }
  if (date.getTime() <= now.getTime()) {
    throw new BadRequestException({ errorCode: 'gupshup_own_expiry_past' });
  }
  return date;
}
