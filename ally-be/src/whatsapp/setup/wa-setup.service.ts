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
import { GupshupPartnerClient } from '../provider/gupshup-partner.client';
import { WhatsAppBusinessNumberService } from '../service/whatsapp-business-number.service';
import { WhatsAppCredentialCipherService } from '../service/whatsapp-credential-cipher.service';
import {
  GupshupSetupEvent,
  parseGupshupSetupEvents,
} from '../util/gupshup-webhook';
import {
  SETUP_ROUTES,
  SetupRoute,
  SetupStatus,
  SetupSteps,
  applySetupEvent,
  gupshupTrouble,
  initialSteps,
  numberConnected,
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
  route: SetupRoute;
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
  createdAt: Date;
  updatedAt: Date;
}

/** What the setup screen sees. Never a token, secret, app id or sign-up link. */
export interface SetupView {
  id: string;
  chatbotId: string;
  route: SetupRoute;
  status: SetupStatus;
  screen: string | null;
  answers: Record<string, unknown>;
  steps: SetupSteps;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  businessNumberId: string | null;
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
  ) {}

  /** Whether "Ally sets it up for me, through Gupshup" may be offered. */
  gupshupAvailable(): boolean {
    return (
      optInSwitchOn(this.config, OPT_IN_SWITCHES.gupshupSetup) &&
      this.gupshup.configured
    );
  }

  /** The assistant's setup in progress, else its latest finished one; null when it has none. */
  async current(chatbotId: string): Promise<SetupView | null> {
    await this.access.assert(chatbotId, ChatbotMemberRole.VIEWER);
    const row = await this.latest(chatbotId);
    return row ? this.view(row) : null;
  }

  /**
   * Start a setup on a route, or carry on with the one already open. Choosing another route on an
   * open setup starts that route's checklist again (nothing was sent anywhere yet on the old one,
   * or it was a Gupshup app that simply stays unused).
   */
  async start(
    chatbotId: string,
    input: { route: SetupRoute; answers?: Record<string, unknown> },
  ): Promise<SetupView> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    if (!SETUP_ROUTES.includes(input.route)) {
      throw new BadRequestException({ errorCode: 'setup_route_unknown' });
    }
    if (input.route === 'gupshup' && !this.gupshupAvailable()) {
      throw new BadRequestException({ errorCode: 'setup_gupshup_off' });
    }
    const now = new Date();
    const open = await this.open(chatbotId);
    if (open && open.route === input.route) {
      if (input.answers) await this.saveAnswers(open.id, input.answers);
      return this.view((await this.byId(open.id))!);
    }
    const steps = initialSteps(input.route, now);
    if (open) {
      await this.dataSource.query(
        `UPDATE wa_number_setups
            SET route = $2, steps = $3, status = 'started', answers = answers || $4::jsonb,
                "updatedAt" = now()
          WHERE id = $1`,
        [
          open.id,
          input.route,
          JSON.stringify(steps),
          JSON.stringify(input.answers ?? {}),
        ],
      );
      return this.view((await this.byId(open.id))!);
    }
    const secretEnc =
      input.route === 'gupshup'
        ? await this.cipher.encrypt(randomBytes(32).toString('base64url'))
        : null;
    const rows: SetupRow[] = await this.dataSource.query(
      `INSERT INTO wa_number_setups
         (chatbot_id, route, status, answers, steps, webhook_key, webhook_secret_enc, created_by)
       VALUES ($1, $2, 'started', $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        chatbotId,
        input.route,
        JSON.stringify(input.answers ?? {}),
        JSON.stringify(steps),
        randomBytes(24).toString('base64url'),
        secretEnc,
        Number(ExecutionManager.getUserId() ?? 0) || null,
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
    if (open.gupshup_app_id && open.app_token_enc) {
      try {
        const token = await this.cipher.decrypt(
          open.app_token_enc,
          'app token',
        );
        await this.gupshup.deleteSubscriptions(open.gupshup_app_id, token);
      } catch (error) {
        this.logger.warn(
          `Gupshup subscription not removed for setup ${open.id}: ${this.message(error)}`,
        );
      }
    }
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
        await this.gupshup.subscribeV3(appId, appToken, {
          url: this.callbackUrl(row.webhook_key),
          tag: `ally-${row.id.slice(0, 8)}`,
          secret,
        });
        await this.update(row.id, { subscribed_at: now });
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
        WHERE webhook_key = $1 AND route = 'gupshup' AND status IN ('started', 'waiting')`,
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
    const wentLive = events.some((e) => e.kind === 'live') && !row.waba_id;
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
    });
    const now = new Date();
    await this.saveSteps(row, numberConnected(this.stepsOf(row, now), now), {
      business_number_id: number.id,
      waba_id: wabaId,
      last_event_at: now,
    });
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
