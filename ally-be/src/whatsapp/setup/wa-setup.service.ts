import { randomBytes } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import { OPT_IN_SWITCHES, optInSwitchOn } from 'src/chatbot/safety/switches';
import { AppConfigService } from 'src/config/config.service';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { LoggerService } from 'src/logger/logger.service';
import { SlackService } from 'src/notification/service/slack.service';
import { GupshupPartnerClient } from '../provider/gupshup-partner.client';
import {
  GupshupOwnAuthService,
  GupshupOwnHolder,
} from '../provider/gupshup-own-auth.service';
import {
  GupshupOwnAuth,
  GupshupSelfServeClient,
  isUnsupported,
} from '../provider/gupshup-self-serve.client';
import { ConsentLedgerService } from '../outbound/contacts/consent-ledger.service';
import { lastFourOf } from '../util/wa-address';
import { GupshupOwnAuthKind } from '../type/whatsapp-provider.interface';
import { secretExpiry } from '../service/whatsapp-business-number.service';
import { WhatsAppBusinessNumberService } from '../service/whatsapp-business-number.service';
import { WhatsAppCredentialCipherService } from '../service/whatsapp-credential-cipher.service';
import {
  GupshupSetupEvent,
  parseGupshupSetupEvents,
} from '../util/gupshup-webhook';
import {
  SETUP_ROUTES,
  SETUP_STEPS,
  SetupRoute,
  SetupStatus,
  SetupSteps,
  applySetupEvent,
  gupshupOwnLinked,
  gupshupTrouble,
  initialSteps,
  numberConnected,
  ownAppConnected,
  readSteps,
  signupOpened,
  statusOf,
} from './setup-steps';

/** Gupshup's sign-up link lasts 5 days; a new one is made an hour before that. */
const EMBED_LINK_MS = (5 * 24 - 1) * 60 * 60 * 1000;

/** A setup row as stored (raw SQL, as WA-A, WA-B and WA-C's tables). */
export interface SetupRow {
  id: string;
  chatbot_id: string;
  route: SetupRoute | null;
  status: SetupStatus;
  screen: string | null;
  answers: Record<string, unknown>;
  steps: unknown;
  gupshup_app_id: string | null;
  app_token_enc: string | null;
  webhook_key: string;
  webhook_secret_enc: string | null;
  subscribed_at: Date | null;
  embed_link_at: Date | null;
  embed_links_made: number;
  waba_id: string | null;
  display_phone_number: string | null;
  verified_name: string | null;
  business_number_id: string | null;
  last_event_at: Date | null;
  last_error: string | null;
  created_by: number | null;
  /** WA-G2 (`gupshup_own`): how Ally signs in; the key or secret is in `app_token_enc`. */
  gupshup_auth?: GupshupOwnAuthKind | null;
  gupshup_secret_expires_at?: Date | null;
  gupshup_token_enc?: string | null;
  gupshup_token_expires_at?: Date | null;
  /** WA-G2: Ally's own subscription on the app (both Gupshup routes). */
  gupshup_subscription_id?: string | null;
  /** WA-G2: 'api' (Ally added its webhook) or 'manual' (the owner pasted it). */
  subscribe_mode?: 'api' | 'manual' | null;
  createdAt: Date;
  updatedAt: Date;
}

/** WA-G2: another webhook on the client's app, as the owner's screen names it (its host only). */
export interface GupshupOwnOtherWebhook {
  id: string;
  place: string;
}

/** Ally admins' view of a setup (brief §3). */
export interface SetupAdminView extends SetupView {
  chatbotName: string | null;
  /** The step it waits on (needs you first, then waiting), and since when. */
  waitingOn: {
    step: string;
    state: string;
    reason: string | null;
    since: string;
  } | null;
  /** What the owner sent with "Ask Ally to do it for me". */
  askAlly: {
    number: string;
    callTime: string;
    note: string;
    sentAt: string;
  } | null;
  lastError: string | null;
  checkedAt: string;
}

/** What the setup screen sees. Never a token, secret, app id or sign-up link. */
export interface SetupView {
  id: string;
  chatbotId: string;
  route: SetupRoute | null;
  status: SetupStatus;
  screen: string | null;
  answers: Record<string, unknown>;
  steps: SetupSteps;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  businessNumberId: string | null;
  /**
   * WA-G2: where an own-Gupshup setup is, for resuming. Never the key, the app id or the URL
   * (the URL's key is a secret; "Connect" gives it to the owner again when they need it).
   */
  gupshupOwn: {
    checked: boolean;
    auth: GupshupOwnAuthKind | null;
    secretExpiresAt: Date | null;
    subscribeMode: 'api' | 'manual' | null;
    business: string | null;
  } | null;
  startedAt: Date;
  updatedAt: Date;
}

/**
 * WA-G §2: the guided WhatsApp setup's state, and its Gupshup route end to end.
 *
 * A setup lives in `wa_number_setups` from the first question until the number answers, which
 * may take days of Meta review; the screen reads it back to resume. On the Gupshup route it also
 * holds the app, its token (encrypted) and the webhook key and secret that the number inherits.
 *
 * The Gupshup route is opt-in (`ASSISTANT_GUPSHUP_SETUP_ENABLED`, off until Gupshup approves
 * Ally's Solution ID). Turning it off stops new Gupshup setups and sign-up links; numbers already
 * connected, and setups already waiting on Meta, keep receiving their events.
 */
@Injectable()
export class WaSetupService {
  private readonly logger = LoggerService.getInstance(WaSetupService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly access: ChatbotAccessService,
    private readonly cipher: WhatsAppCredentialCipherService,
    private readonly numbers: WhatsAppBusinessNumberService,
    private readonly gupshup: GupshupPartnerClient,
    private readonly appConfig: AppConfigService,
    @Optional() private readonly config?: ConfigService,
    // "Ask Ally to do it for me" tells the Ally team.
    @Optional() private readonly slack?: SlackService,
    // WA-G2: an organisation's own Gupshup account.
    @Optional() private readonly ownAuth?: GupshupOwnAuthService,
    @Optional() private readonly selfServe?: GupshupSelfServeClient,
    // WA-G2: the people the business blocked in Gupshup are opted out here too.
    @Optional() private readonly ledger?: ConsentLedgerService,
  ) {}

  /** WA-G2: whether "I already use Gupshup" may be offered (off until SF1 is deployed). */
  gupshupOwnAvailable(): boolean {
    return (
      optInSwitchOn(this.config, OPT_IN_SWITCHES.gupshupOwnSetup) &&
      Boolean(this.ownAuth && this.selfServe)
    );
  }

  /** Whether "Ally sets it up for me, through Gupshup" may be offered. */
  gupshupAvailable(): boolean {
    return (
      optInSwitchOn(this.config, OPT_IN_SWITCHES.gupshupSetup) &&
      this.gupshup.configured
    );
  }

  /**
   * The assistant's setup in progress, else its latest finished one; null when it has none. An
   * open setup whose assistant has had a WhatsApp message since it began is connected now,
   * whichever route made the number (Meta's own app, or the Ally team by hand).
   */
  async current(chatbotId: string): Promise<SetupView | null> {
    await this.access.assert(chatbotId, ChatbotMemberRole.VIEWER);
    let row = await this.latest(chatbotId);
    if (row && (row.status === 'started' || row.status === 'waiting')) {
      const numberId = await this.firstMessageSince(chatbotId, row.createdAt);
      if (numberId) {
        const now = new Date();
        await this.saveSteps(
          row,
          numberConnected(this.stepsOf(row, now), now, row.route ?? 'ask_ally'),
          {
            business_number_id: row.business_number_id ?? numberId,
            last_event_at: now,
          },
        );
        row = (await this.byId(row.id))!;
      }
    }
    return row ? this.view(row) : null;
  }

  /**
   * Own Meta app: the four details, checked with Meta and saved as the assistant's number (the
   * existing manual connect). Gives back where Meta must send webhooks, for the last screen.
   */
  async connectOwnApp(
    chatbotId: string,
    input: {
      phoneNumberId: string;
      wabaId: string;
      accessToken: string;
      appSecret: string;
    },
  ): Promise<{
    setup: SetupView;
    callbackUrl: string | null;
    verifyToken: string | null;
  }> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    const row = await this.open(chatbotId);
    if (!row || row.route !== 'meta_own_app') {
      throw new BadRequestException({ errorCode: 'setup_none' });
    }
    const number = await this.numbers.connectManual({ chatbotId, ...input });
    const now = new Date();
    await this.saveSteps(row, ownAppConnected(this.stepsOf(row, now), now), {
      business_number_id: number.id,
      waba_id: number.wabaId,
      display_phone_number: number.displayPhoneNumber,
      verified_name: number.verifiedName,
    });
    return {
      setup: this.view((await this.byId(row.id))!),
      callbackUrl: number.callbackUrl,
      verifyToken: number.verifyToken,
    };
  }

  /**
   * "Ask Ally to do it for me": the number, when to call and a note, kept on the setup for the
   * Ally team (Assistants admin → Channels & numbers), and a Slack message to say a request came
   * in. The message names the assistant, never the number. Sent once per setup.
   */
  async askAlly(
    chatbotId: string,
    input: { number: string; callTime: string; note?: string },
  ): Promise<SetupView> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    const row = await this.open(chatbotId);
    if (!row || row.route !== 'ask_ally') {
      throw new BadRequestException({ errorCode: 'setup_none' });
    }
    const already = Boolean(
      (row.answers?.askAlly as { sentAt?: string } | undefined)?.sentAt,
    );
    await this.saveAnswers(row.id, {
      askAlly: {
        number: String(input.number).slice(0, 32),
        callTime: String(input.callTime).slice(0, 32),
        note: String(input.note ?? '').slice(0, 1000),
        sentAt:
          (row.answers?.askAlly as { sentAt?: string } | undefined)?.sentAt ??
          new Date().toISOString(),
      },
    });
    if (!already) {
      const [bot]: { name: string | null }[] = await this.dataSource.query(
        `SELECT name FROM chatbots WHERE id = $1`,
        [chatbotId],
      );
      void this.slack?.sendMessage(
        `WhatsApp setup: "${bot?.name ?? chatbotId}" asked Ally to connect their number ` +
          `(call: ${String(input.callTime).slice(0, 32)}). ` +
          `Details: Assistants admin → Channels & numbers.`,
      );
    }
    return this.view((await this.byId(row.id))!);
  }

  /**
   * Ally admins (brief §3): every setup in progress, and those that ended in the last 30 days,
   * with the step each is waiting on and when it last changed. Never a token or secret.
   */
  async adminList(): Promise<SetupAdminView[]> {
    await this.access.assertPlatformAdmin();
    const rows: (SetupRow & { chatbot_name: string | null })[] =
      await this.dataSource.query(
        `SELECT s.*, c.name AS chatbot_name
           FROM wa_number_setups s
           LEFT JOIN chatbots c ON c.id = s.chatbot_id
          WHERE s.status IN ('started', 'waiting')
             OR s."updatedAt" > now() - interval '30 days'
          ORDER BY (s.status IN ('started', 'waiting')) DESC, s."updatedAt" DESC
          LIMIT 200`,
      );
    const now = new Date();
    return rows.map((row) => {
      const view = this.view(row);
      const waiting =
        SETUP_STEPS.find((k) => view.steps[k].state === 'needs_you') ??
        SETUP_STEPS.find((k) => view.steps[k].state === 'waiting') ??
        null;
      const ask = row.answers?.askAlly as
        | { number?: string; callTime?: string; note?: string; sentAt?: string }
        | undefined;
      return {
        ...view,
        chatbotName: row.chatbot_name,
        waitingOn: waiting
          ? {
              step: waiting,
              state: view.steps[waiting].state,
              reason: view.steps[waiting].reason ?? null,
              since: view.steps[waiting].at,
            }
          : null,
        askAlly: ask?.sentAt
          ? {
              number: ask.number ?? '',
              callTime: ask.callTime ?? '',
              note: ask.note ?? '',
              sentAt: ask.sentAt,
            }
          : null,
        lastError: row.last_error,
        checkedAt: now.toISOString(),
      };
    });
  }

  /**
   * The assistant's first WhatsApp message since a time: the id of the number it came to, or
   * null. Best effort (a failed lookup reads as none).
   */
  private async firstMessageSince(
    chatbotId: string,
    since: Date,
  ): Promise<string | null> {
    try {
      const rows: { id: string }[] = await this.dataSource.query(
        `SELECT n.id
           FROM wa_business_numbers n
           JOIN connectors c ON c.id = n.connector_id
                            AND c.chatbot_id = $1 AND c."deletedAt" IS NULL
          WHERE n."deletedAt" IS NULL
            AND EXISTS (
              SELECT 1 FROM wa_contacts wc
                JOIN wa_messages m ON m.contact_id = wc.id
               WHERE wc.business_number_id = n.id
                 AND m.direction = 'inbound' AND m."createdAt" >= $2)
          LIMIT 1`,
        [chatbotId, since],
      );
      return rows[0]?.id ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Start a setup, or carry on with the one already open. With no route it starts before
   * question 2 (or carries on, whatever its route). Choosing another route on an open setup
   * starts that route's checklist again (nothing was sent anywhere yet on the old one, or it was
   * a Gupshup app that simply stays unused).
   */
  async start(
    chatbotId: string,
    input: { route?: SetupRoute | null; answers?: Record<string, unknown> },
  ): Promise<SetupView> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    const route = input.route ?? null;
    if (route !== null && !SETUP_ROUTES.includes(route)) {
      throw new BadRequestException({ errorCode: 'setup_route_unknown' });
    }
    if (route === 'gupshup' && !this.gupshupAvailable()) {
      throw new BadRequestException({ errorCode: 'setup_gupshup_off' });
    }
    if (route === 'gupshup_own' && !this.gupshupOwnAvailable()) {
      throw new BadRequestException({ errorCode: 'setup_gupshup_own_off' });
    }
    const now = new Date();
    const open = await this.open(chatbotId);
    if (open && (route === null || open.route === route)) {
      if (input.answers) await this.saveAnswers(open.id, input.answers);
      return this.view((await this.byId(open.id))!);
    }
    const steps = initialSteps(route, now);
    if (open) {
      // A setup that switches to Gupshup needs the webhook secret it didn't need before.
      const secretEnc =
        isGupshupRoute(route) && !open.webhook_secret_enc
          ? await this.cipher.encrypt(randomBytes(32).toString('base64url'))
          : null;
      await this.dataSource.query(
        `UPDATE wa_number_setups
            SET route = $2, steps = $3, status = $5, answers = answers || $4::jsonb,
                webhook_secret_enc = COALESCE(webhook_secret_enc, $6),
                "updatedAt" = now()
          WHERE id = $1`,
        [
          open.id,
          route,
          JSON.stringify(steps),
          JSON.stringify(input.answers ?? {}),
          statusOf(steps),
          secretEnc,
        ],
      );
      return this.view((await this.byId(open.id))!);
    }
    const secretEnc = isGupshupRoute(route)
      ? await this.cipher.encrypt(randomBytes(32).toString('base64url'))
      : null;
    // The status follows the steps: an "Ask Ally" setup is waiting from the start.
    const rows: SetupRow[] = await this.dataSource.query(
      `INSERT INTO wa_number_setups
         (chatbot_id, route, status, answers, steps, webhook_key, webhook_secret_enc, created_by)
       VALUES ($1, $2, $8, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        chatbotId,
        route,
        JSON.stringify(input.answers ?? {}),
        JSON.stringify(steps),
        randomBytes(24).toString('base64url'),
        secretEnc,
        Number(ExecutionManager.getUserId() ?? 0) || null,
        statusOf(steps),
      ],
    );
    return this.view(rows[0]);
  }

  /** Where the person is and what they answered, so leaving and coming back resumes there. */
  async saveProgress(
    chatbotId: string,
    input: { screen?: string; answers?: Record<string, unknown> },
  ): Promise<SetupView> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    const open = await this.open(chatbotId);
    if (!open) throw new BadRequestException({ errorCode: 'setup_none' });
    await this.dataSource.query(
      `UPDATE wa_number_setups
          SET screen = COALESCE($2, screen), answers = answers || $3::jsonb, "updatedAt" = now()
        WHERE id = $1`,
      [
        open.id,
        input.screen ? String(input.screen).slice(0, 32) : null,
        JSON.stringify(input.answers ?? {}),
      ],
    );
    return this.view((await this.byId(open.id))!);
  }

  /** Stop the setup. A Gupshup app made for it stops calling us. */
  async cancel(chatbotId: string): Promise<void> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    const open = await this.open(chatbotId);
    if (!open) return;
    await this.dataSource.query(
      `UPDATE wa_number_setups SET status = 'cancelled', "updatedAt" = now() WHERE id = $1`,
      [open.id],
    );
    // WA-G2: only Ally's own subscription, by its id; the app's others are never touched.
    if (
      open.gupshup_app_id &&
      open.app_token_enc &&
      open.gupshup_subscription_id
    ) {
      try {
        if (open.route === 'gupshup_own') {
          await this.selfServe?.deleteSubscription(
            open.gupshup_app_id,
            await this.ownAuthOf(open),
            open.gupshup_subscription_id,
          );
        } else {
          const token = await this.cipher.decrypt(
            open.app_token_enc,
            'app token',
          );
          await this.gupshup.deleteSubscription(
            open.gupshup_app_id,
            token,
            open.gupshup_subscription_id,
          );
        }
      } catch (error) {
        this.logger.warn(
          `Gupshup subscription not removed for setup ${open.id}: ${this.message(error)}`,
        );
      }
    }
  }

  /**
   * WA-G2, "Check with Gupshup": the app id and the key or Customer Secret the owner typed, tried
   * on Gupshup, and kept (encrypted) only when Gupshup accepts them. Gives back the number and
   * names Gupshup has for the app, for "Is this the right number?". A refusal is a 400 with the
   * screen's code (`gupshup_own_wrong_key`, `…_wrong_app`, `…_unreachable`, `…_taken`).
   */
  async checkGupshupOwn(
    chatbotId: string,
    input: {
      appId: string;
      kind: GupshupOwnAuthKind;
      value: string;
      expiresOn?: string | null;
    },
  ): Promise<{
    setup: SetupView;
    found: {
      number: string | null;
      name: string | null;
      business: string | null;
    };
  }> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    const row = await this.openOwn(chatbotId);
    const appId = String(input.appId ?? '').trim();
    if (!/^[A-Za-z0-9-]{8,64}$/.test(appId)) {
      throw new BadRequestException({ errorCode: 'gupshup_own_wrong_app' });
    }
    const expiresAt = secretExpiry(input.kind, input.expiresOn);
    const [taken]: { id: string }[] = await this.dataSource.query(
      `SELECT id FROM wa_business_numbers
        WHERE gupshup_app_id = $1 AND "deletedAt" IS NULL
       UNION ALL
       SELECT id FROM wa_number_setups
        WHERE gupshup_app_id = $1 AND id <> $2 AND status IN ('started', 'waiting')
       LIMIT 1`,
      [appId, row.id],
    );
    if (taken) {
      throw new BadRequestException({ errorCode: 'gupshup_own_taken' });
    }
    const { minted, profile } = await this.ownAuth!.verify(
      appId,
      input.kind,
      input.value,
    );
    await this.update(row.id, {
      gupshup_app_id: appId,
      app_token_enc: await this.cipher.encrypt(input.value),
      gupshup_auth: input.kind,
      gupshup_secret_expires_at: expiresAt,
      gupshup_token_enc: minted
        ? await this.cipher.encrypt(minted.token)
        : null,
      gupshup_token_expires_at: minted?.expiresAt ?? null,
      // A new app means Ally's webhook isn't on it yet.
      gupshup_subscription_id:
        row.gupshup_app_id === appId ? row.gupshup_subscription_id : null,
      subscribe_mode: row.gupshup_app_id === appId ? row.subscribe_mode : null,
      subscribed_at: row.gupshup_app_id === appId ? row.subscribed_at : null,
      waba_id: profile.wabaId,
      display_phone_number: profile.phone ? profile.phone.slice(0, 32) : null,
      verified_name: profile.wabaName,
      last_error: null,
    });
    await this.saveAnswers(row.id, {
      gupshupOwn: { business: profile.businessName },
    });
    return {
      setup: this.view((await this.byId(row.id))!),
      found: {
        number: profile.phone,
        name: profile.wabaName,
        business: profile.businessName,
      },
    };
  }

  /**
   * WA-G2 (§3): every other webhook on the client's app, by host, so the owner can see what else
   * answers this number. Null when Gupshup won't list them for a self-serve account: the screen
   * then asks the owner to check in Gupshup.
   */
  async gupshupOwnWebhooks(
    chatbotId: string,
  ): Promise<{ others: GupshupOwnOtherWebhook[] | null }> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    const row = await this.openOwn(chatbotId, true);
    try {
      const all = await this.selfServe!.listSubscriptions(
        row.gupshup_app_id!,
        await this.ownAuthOf(row),
      );
      const ours = this.gupshupOwnCallbackUrl(row.webhook_key);
      return {
        others: all
          .filter(
            (sub) => sub.id !== row.gupshup_subscription_id && sub.url !== ours,
          )
          .map((sub) => ({ id: sub.id, place: hostOf(sub.url) })),
      };
    } catch (error) {
      this.logger.warn(
        `Gupshup webhooks not listed for setup ${row.id}: ${this.message(error)}`,
      );
      return { others: null };
    }
  }

  /**
   * WA-G2 (§3): stop one of the app's OTHER webhooks, after the owner's explicit yes. Only an id
   * Gupshup lists for this app, and never Ally's own; one at a time, by its id.
   */
  async removeGupshupOwnWebhook(
    chatbotId: string,
    input: { subscriptionId: string; confirm: boolean },
  ): Promise<{ others: GupshupOwnOtherWebhook[] | null }> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    if (input.confirm !== true) {
      throw new BadRequestException({
        errorCode: 'gupshup_own_remove_confirm',
      });
    }
    const row = await this.openOwn(chatbotId, true);
    const listed = await this.gupshupOwnWebhooks(chatbotId);
    const target = listed.others?.find((o) => o.id === input.subscriptionId);
    if (!target) {
      throw new BadRequestException({
        errorCode: 'gupshup_own_remove_unknown',
      });
    }
    try {
      await this.selfServe!.deleteSubscription(
        row.gupshup_app_id!,
        await this.ownAuthOf(row),
        target.id,
      );
    } catch (error) {
      this.logger.warn(
        `Gupshup webhook ${target.id} not removed for setup ${row.id}: ${this.message(error)}`,
      );
      throw new BadRequestException({ errorCode: 'gupshup_own_remove_failed' });
    }
    const removed = Array.isArray(
      (row.answers?.gupshupOwn as { removed?: unknown } | undefined)?.removed,
    )
      ? ((row.answers.gupshupOwn as { removed: unknown[] })
          .removed as unknown[])
      : [];
    await this.saveAnswers(row.id, {
      gupshupOwn: {
        ...((row.answers?.gupshupOwn as object) ?? {}),
        removed: [
          ...removed,
          { id: target.id, place: target.place, at: new Date().toISOString() },
        ],
      },
    });
    this.logger.info(
      `Setup ${row.id}: the owner removed webhook ${target.id} (${target.place}) from their Gupshup app`,
    );
    return this.gupshupOwnWebhooks(chatbotId);
  }

  /**
   * WA-G2, "Connect": the owner confirmed nothing else answers this number (§3). Ally adds its own
   * v3 webhook to the app (once), or, when Gupshup won't let it, gives back the URL for the owner
   * to paste into Gupshup's dashboard. The number is connected when its first message arrives.
   * The URL carries the number's unguessable key, so it goes only to the owner, only here.
   */
  async connectGupshupOwn(
    chatbotId: string,
    input: { otherSystemOff: boolean },
  ): Promise<{
    setup: SetupView;
    mode: 'api' | 'manual';
    callbackUrl: string | null;
  }> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    if (input.otherSystemOff !== true) {
      throw new BadRequestException({ errorCode: 'gupshup_own_confirm' });
    }
    let row = await this.openOwn(chatbotId, true);
    const url = this.gupshupOwnCallbackUrl(row.webhook_key);
    const now = new Date();
    const auth = await this.ownAuthOf(row);
    let mode: 'api' | 'manual' = row.subscribe_mode ?? 'api';
    if (!row.subscribed_at) {
      try {
        const secret = await this.cipher.decrypt(
          row.webhook_secret_enc ?? '',
          'webhook secret',
        );
        const { subscriptionId } = await this.selfServe!.subscribeV3(
          row.gupshup_app_id!,
          auth,
          { url, tag: `ally-${row.id.slice(0, 8)}`, secret },
        );
        mode = 'api';
        await this.update(row.id, {
          gupshup_subscription_id: subscriptionId,
          subscribe_mode: 'api',
          subscribed_at: now,
        });
      } catch (error) {
        if (!isUnsupported(error)) {
          this.logger.error(
            `Gupshup webhook not added for setup ${row.id}: ${this.message(error)}`,
          );
          throw new BadRequestException({
            errorCode: 'gupshup_own_unreachable',
          });
        }
        // Gupshup has no self-serve subscription call for this account: the owner pastes it.
        mode = 'manual';
        await this.update(row.id, {
          subscribe_mode: 'manual',
          subscribed_at: now,
        });
      }
    }
    const approved = await this.selfServe!.hasApprovedTemplate(
      row.gupshup_app_id!,
      auth,
    ).catch(() => false);
    row = (await this.byId(row.id))!;
    await this.saveSteps(
      row,
      gupshupOwnLinked(this.stepsOf(row, now), now, approved),
      {
        last_error: null,
      },
    );
    await this.saveAnswers(row.id, {
      gupshupOwn: {
        ...((row.answers?.gupshupOwn as object) ?? {}),
        otherSystemOffAt: now.toISOString(),
      },
    });
    return {
      setup: this.view((await this.byId(row.id))!),
      mode,
      callbackUrl: mode === 'manual' ? url : null,
    };
  }

  /**
   * "Connect with Meta" on the Gupshup route: make the app (once), get its token (once), point
   * its webhooks at us (once), and give back the sign-up link for a new window. The link is never
   * stored or logged. A Gupshup failure leaves the checklist on "waiting", tells Ally (an error
   * log), and gives the screen a code, never Gupshup's words.
   */
  async openGupshupSignup(
    chatbotId: string,
    opts: { lang?: string } = {},
  ): Promise<{ link: string }> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    if (!this.gupshupAvailable()) {
      throw new BadRequestException({ errorCode: 'setup_gupshup_off' });
    }
    let row = await this.open(chatbotId);
    if (!row || row.route !== 'gupshup') {
      throw new BadRequestException({ errorCode: 'setup_none' });
    }
    const now = new Date();
    try {
      if (!row.gupshup_app_id) {
        const { appId } = await this.gupshup.createApp(appNameFor(row));
        await this.update(row.id, { gupshup_app_id: appId });
        row = (await this.byId(row.id))!;
      }
      const appId = row.gupshup_app_id!;
      let appToken: string;
      if (row.app_token_enc) {
        appToken = await this.cipher.decrypt(row.app_token_enc, 'app token');
      } else {
        appToken = await this.gupshup.appToken(appId);
        await this.update(row.id, {
          app_token_enc: await this.cipher.encrypt(appToken),
        });
      }
      if (!row.subscribed_at) {
        const secret = await this.cipher.decrypt(
          row.webhook_secret_enc ?? '',
          'webhook secret',
        );
        const { subscriptionId } = await this.gupshup.subscribeV3(
          appId,
          appToken,
          {
            url: this.callbackUrl(row.webhook_key),
            tag: `ally-${row.id.slice(0, 8)}`,
            secret,
          },
        );
        // WA-G2: kept, so a disconnect removes this subscription and no other.
        await this.update(row.id, {
          subscribed_at: now,
          gupshup_subscription_id: subscriptionId,
        });
      }
      const expired =
        !row.embed_link_at ||
        now.getTime() - new Date(row.embed_link_at).getTime() > EMBED_LINK_MS;
      const { link } = await this.gupshup.embedLink(appId, {
        user: 'Ally',
        lang: opts.lang,
        regenerate: Boolean(row.embed_link_at) && expired,
      });
      if (expired) {
        await this.dataSource.query(
          `UPDATE wa_number_setups
              SET embed_link_at = $2, embed_links_made = embed_links_made + 1
            WHERE id = $1`,
          [row.id, now],
        );
      }
      await this.saveSteps(row, signupOpened(this.stepsOf(row, now), now), {
        last_error: null,
      });
      return { link };
    } catch (error) {
      const fresh = (await this.byId(row.id)) ?? row;
      await this.saveSteps(
        fresh,
        gupshupTrouble(this.stepsOf(fresh, now), now),
        {
          last_error: this.message(error).slice(0, 500),
        },
      );
      this.logger.error(
        `Gupshup sign-up could not be opened for setup ${row.id}: ${this.message(error)}`,
      );
      throw new BadRequestException({ errorCode: 'setup_gupshup_unavailable' });
    }
  }

  /**
   * The setup whose webhook URL this is, while it is still waiting for its number (the Gupshup
   * route only). Once connected, the URL is the number's; after a disconnect it is nobody's.
   */
  async findByWebhookKey(webhookKey: string): Promise<SetupRow | null> {
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(webhookKey)) return null;
    const rows: SetupRow[] = await this.dataSource.query(
      `SELECT * FROM wa_number_setups
        WHERE webhook_key = $1 AND route IN ('gupshup', 'gupshup_own')
          AND status IN ('started', 'waiting')`,
      [webhookKey],
    );
    return rows[0] ?? null;
  }

  async secretFor(row: SetupRow): Promise<string | undefined> {
    return row.webhook_secret_enc
      ? this.cipher.decrypt(row.webhook_secret_enc, 'webhook secret')
      : undefined;
  }

  /**
   * One Gupshup callback's account and template events, applied to the setup of the app it is
   * for. When the app goes live, Gupshup is asked for the WhatsApp account's id, number and name,
   * and business-scoped IDs are switched on (both best effort).
   */
  async recordGupshupEvents(appId: string, body: unknown): Promise<void> {
    const events = parseGupshupSetupEvents(body).filter(
      (e): e is Exclude<GupshupSetupEvent, { kind: 'number' }> =>
        e.kind !== 'number',
    );
    if (!events.length) return;
    const rows: SetupRow[] = await this.dataSource.query(
      `SELECT * FROM wa_number_setups
        WHERE gupshup_app_id = $1 AND status <> 'cancelled'`,
      [appId],
    );
    const row = rows[0];
    if (!row) return;
    const now = new Date();
    let steps = this.stepsOf(row, now);
    // Ally's partner account only: an own account's number is live already (WA-G2).
    const wentLive =
      row.route === 'gupshup' &&
      events.some((e) => e.kind === 'live') &&
      !row.waba_id;
    for (const event of events) steps = applySetupEvent(steps, event, now);
    await this.saveSteps(row, steps, { last_event_at: now });
    if (wentLive) await this.afterLive(row);
  }

  /**
   * The first message (or status) on a live Gupshup app names Meta's phone number id, which no
   * Gupshup API gives: the number is connected to the assistant then, and that message is
   * answered like any other. Idempotent: a second call returns the same number.
   */
  async connectFromMessage(
    row: SetupRow,
    seen: {
      phoneNumberId: string;
      displayPhoneNumber: string | null;
      wabaId: string | null;
    },
  ): Promise<string> {
    if (row.business_number_id) return row.business_number_id;
    const wabaId = row.waba_id ?? seen.wabaId;
    if (
      !row.gupshup_app_id ||
      !row.app_token_enc ||
      !wabaId ||
      !row.webhook_secret_enc
    ) {
      throw new ConflictException(
        'This setup is not ready to connect a number.',
      );
    }
    const own = row.route === 'gupshup_own';
    if (own && !row.gupshup_auth) {
      throw new ConflictException(
        'This setup is not ready to connect a number.',
      );
    }
    // The token may have been renewed since the setup row was read.
    const fresh = own ? ((await this.byId(row.id)) ?? row) : row;
    const number = await this.numbers.connectGupshup({
      chatbotId: row.chatbot_id,
      phoneNumberId: seen.phoneNumberId,
      wabaId,
      gupshupAppId: row.gupshup_app_id,
      appTokenEnc: row.app_token_enc,
      webhookKey: row.webhook_key,
      webhookSecretEnc: row.webhook_secret_enc,
      displayPhoneNumber: row.display_phone_number ?? seen.displayPhoneNumber,
      verifiedName: row.verified_name,
      createdBy: row.created_by ?? 0,
      subscriptionId: row.gupshup_subscription_id ?? null,
      own: own
        ? {
            auth: row.gupshup_auth!,
            secretExpiresAt: row.gupshup_secret_expires_at ?? null,
            tokenEnc: fresh.gupshup_token_enc ?? null,
            tokenExpiresAt: fresh.gupshup_token_expires_at ?? null,
          }
        : null,
    });
    if (own) {
      // Not awaited: the first message is answered without waiting on Gupshup's list.
      void this.importBlocked(fresh, number.id).catch((error) =>
        this.logger.warn(
          `Gupshup blocked list not imported for number ${number.id}: ${this.message(error)}`,
        ),
      );
    }
    const now = new Date();
    await this.saveSteps(
      row,
      numberConnected(this.stepsOf(row, now), now, row.route ?? 'ask_ally'),
      {
        business_number_id: number.id,
        waba_id: wabaId,
        last_event_at: now,
      },
    );
    return number.id;
  }

  /** After go-live: the account's details, and business-scoped IDs on. Never blocks the event. */
  private async afterLive(row: SetupRow): Promise<void> {
    if (!row.gupshup_app_id || !row.app_token_enc) return;
    try {
      const token = await this.cipher.decrypt(row.app_token_enc, 'app token');
      const info = await this.gupshup.wabaInfo(row.gupshup_app_id, token);
      await this.update(row.id, {
        waba_id: info.wabaId,
        display_phone_number: info.phone ? info.phone.slice(0, 32) : null,
        verified_name: info.verifiedName,
      });
      await this.gupshup
        .enableBusinessScopedIds(row.gupshup_app_id, token)
        .catch((error) =>
          this.logger.warn(
            `Business-scoped IDs not switched on for setup ${row.id}: ${this.message(error)}`,
          ),
        );
    } catch (error) {
      this.logger.error(
        `Gupshup account details not read for setup ${row.id}: ${this.message(error)}`,
      );
    }
  }

  /**
   * WA-G2: the people the business blocked on this number in Gupshup, opted out here (WA-B's
   * ledger), so no reminder or campaign ever reaches them. Returns how many were new.
   */
  async importBlocked(row: SetupRow, numberId: string): Promise<number> {
    if (!this.selfServe || !row.gupshup_app_id) return 0;
    const phones = await this.selfServe.blockedPhones(
      row.gupshup_app_id,
      await this.ownAuthOf(row),
    );
    let added = 0;
    for (const phone of [...new Set(phones)]) {
      const [contact]: { id: string; inserted: boolean }[] =
        await this.dataSource.query(
          `INSERT INTO wa_contacts
             (phone_e164, phone_last4, business_number_id, consent_status, opted_out_at,
              first_seen_at, last_seen_at)
           VALUES ($1, $2, $3, 'opted_out', now(), now(), now())
           ON CONFLICT (phone_e164, business_number_id)
             WHERE business_number_id IS NOT NULL
           DO UPDATE SET consent_status = 'opted_out',
                         opted_out_at = COALESCE(wa_contacts.opted_out_at, now())
           RETURNING id, (xmax = 0) AS inserted`,
          [phone, lastFourOf(phone), numberId],
        );
      if (!contact) continue;
      if (contact.inserted) added += 1;
      await this.ledger
        ?.recordKeyword(contact.id, 'opt_out')
        .catch(() => undefined);
    }
    if (phones.length) {
      this.logger.info(
        `WhatsApp number ${numberId}: ${phones.length} people blocked in Gupshup kept opted out`,
      );
    }
    return added;
  }

  /** WA-G2: the open own-Gupshup setup, which must be past "Check with Gupshup" if `checked`. */
  private async openOwn(chatbotId: string, checked = false): Promise<SetupRow> {
    const row = await this.open(chatbotId);
    if (!row || row.route !== 'gupshup_own') {
      throw new BadRequestException({ errorCode: 'setup_none' });
    }
    if (!this.ownAuth || !this.selfServe) {
      throw new BadRequestException({ errorCode: 'setup_gupshup_own_off' });
    }
    if (
      checked &&
      (!row.gupshup_app_id || !row.app_token_enc || !row.gupshup_auth)
    ) {
      throw new BadRequestException({ errorCode: 'gupshup_own_not_checked' });
    }
    return row;
  }

  /** WA-G2: how a setup's calls to the client's account are signed. */
  private async ownAuthOf(row: SetupRow): Promise<GupshupOwnAuth> {
    const holder: GupshupOwnHolder = {
      table: 'wa_number_setups',
      id: row.id,
      appId: row.gupshup_app_id!,
      kind: row.gupshup_auth!,
      credentialEnc: row.app_token_enc!,
      tokenEnc: row.gupshup_token_enc ?? null,
      tokenExpiresAt: row.gupshup_token_expires_at ?? null,
    };
    if (!this.ownAuth) throw new Error('Gupshup self-serve is not available');
    return this.ownAuth.authFor(holder);
  }

  /** WA-G2: the same webhook route as WA-G's; the URL's key names the number. */
  private gupshupOwnCallbackUrl(webhookKey: string): string {
    return this.callbackUrl(webhookKey);
  }

  private callbackUrl(webhookKey: string): string {
    const base = (this.appConfig.api.baseUrl ?? '').replace(/\/$/, '');
    return `${base}/api/v1/webhook/whatsapp/gupshup/${webhookKey}`;
  }

  private stepsOf(row: SetupRow, now: Date): SetupSteps {
    return readSteps(row.steps, row.route, now);
  }

  private async saveSteps(
    row: SetupRow,
    steps: SetupSteps,
    extra: Record<string, unknown> = {},
  ): Promise<void> {
    const cancelled = row.status === 'cancelled';
    await this.update(row.id, {
      ...extra,
      steps: JSON.stringify(steps),
      status: statusOf(steps, cancelled),
    });
  }

  private async saveAnswers(
    id: string,
    answers: Record<string, unknown>,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE wa_number_setups SET answers = answers || $2::jsonb, "updatedAt" = now()
        WHERE id = $1`,
      [id, JSON.stringify(answers)],
    );
  }

  /** Only the named columns (from this file, never from input). */
  private async update(
    id: string,
    patch: Record<string, unknown>,
  ): Promise<void> {
    const keys = Object.keys(patch);
    if (!keys.length) return;
    const sets = keys.map((key, i) =>
      key === 'steps' ? `steps = $${i + 2}::jsonb` : `${key} = $${i + 2}`,
    );
    await this.dataSource.query(
      `UPDATE wa_number_setups SET ${sets.join(', ')}, "updatedAt" = now() WHERE id = $1`,
      [id, ...keys.map((key) => patch[key])],
    );
  }

  private async open(chatbotId: string): Promise<SetupRow | null> {
    const rows: SetupRow[] = await this.dataSource.query(
      `SELECT * FROM wa_number_setups
        WHERE chatbot_id = $1 AND status IN ('started', 'waiting')
        LIMIT 1`,
      [chatbotId],
    );
    return rows[0] ?? null;
  }

  private async latest(chatbotId: string): Promise<SetupRow | null> {
    const rows: SetupRow[] = await this.dataSource.query(
      `SELECT * FROM wa_number_setups
        WHERE chatbot_id = $1 AND status <> 'cancelled'
        ORDER BY (status IN ('started', 'waiting')) DESC, "createdAt" DESC
        LIMIT 1`,
      [chatbotId],
    );
    return rows[0] ?? null;
  }

  private async byId(id: string): Promise<SetupRow | null> {
    const rows: SetupRow[] = await this.dataSource.query(
      `SELECT * FROM wa_number_setups WHERE id = $1`,
      [id],
    );
    return rows[0] ?? null;
  }

  private view(row: SetupRow): SetupView {
    const now = new Date();
    return {
      id: row.id,
      chatbotId: row.chatbot_id,
      route: row.route,
      status: row.status,
      screen: row.screen,
      answers: row.answers ?? {},
      steps: this.stepsOf(row, now),
      displayPhoneNumber: row.display_phone_number,
      verifiedName: row.verified_name,
      businessNumberId: row.business_number_id,
      gupshupOwn:
        row.route === 'gupshup_own'
          ? {
              checked: Boolean(row.gupshup_app_id && row.gupshup_auth),
              auth: row.gupshup_auth ?? null,
              secretExpiresAt: row.gupshup_secret_expires_at ?? null,
              subscribeMode: row.subscribe_mode ?? null,
              business:
                ((row.answers?.gupshupOwn as { business?: string } | undefined)
                  ?.business as string | undefined) ?? null,
            }
          : null,
      startedAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private message(error: unknown): string {
    return error instanceof Error ? error.message : 'unknown error';
  }
}

/**
 * The Gupshup app's name: 6 to 150 characters, no special characters, unique across Gupshup.
 * Built from the setup's id only, so no organisation's name reaches Gupshup's app list.
 */
export function appNameFor(row: Pick<SetupRow, 'id'>): string {
  return `Ally${row.id.replace(/[^A-Za-z0-9]/g, '')}`.slice(0, 40);
}

/** WA-G2: both Gupshup routes need a webhook secret. */
function isGupshupRoute(route: SetupRoute | null): boolean {
  return route === 'gupshup' || route === 'gupshup_own';
}

/** WA-G2: a webhook's address as the owner sees it: its host only (never a path or key). */
export function hostOf(url: string): string {
  try {
    return new URL(url).host || 'an address';
  } catch {
    return 'an address';
  }
}
