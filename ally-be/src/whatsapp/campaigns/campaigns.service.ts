import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { SWITCHES, switchOn } from 'src/chatbot/safety/switches';
import {
  CREDITS_STATE,
  CreditsStateProvider,
} from 'src/billing/service/credits-state.service';
import { BillingCatalogueService } from 'src/billing/service/billing-catalogue.service';
import { countryOf } from 'src/billing/service/whatsapp-pricing.service';
import { failedSendReason } from '../wa-a-copy';
import { PERSON_NAME_FALLBACK } from '../outbound/wa-b-copy';
import { ConsentLedgerService } from '../outbound/contacts/consent-ledger.service';
import { ContactsService } from '../outbound/contacts/contacts.service';
import { normaliseImportPhone } from '../outbound/contacts/contact-csv';
import { SegmentService } from '../outbound/contacts/segment.service';
import { OutboundNumberService } from '../outbound/outbound-number.service';
import { SendRequest, SendResult } from '../outbound/outbound.types';
import { DEFAULT_DAILY_LIMIT } from '../outbound/send/send-rules';
import { OutboundSenderService } from '../outbound/send/outbound-sender.service';
import {
  MessageTemplatesService,
  MessageTemplateView,
} from '../outbound/templates/message-templates.service';
import { variableCount } from '../outbound/templates/template-limits';
import {
  AUTO_PAUSE,
  CampaignAudience,
  CampaignPreview,
  CampaignRecipientView,
  CampaignResults,
  CampaignRow,
  CampaignSkip,
  CampaignVariable,
  CampaignView,
  FEED_PER_TICK,
  PauseReason,
} from './campaign.types';
import { parseQualityWarnings } from './campaign-quality';
import { inrPerUsd } from './inr-rate';
import { atLocal } from '../outbound/zone-time';
import { assistantZone } from 'src/chatbot/agent-tools/list-tools';
import { resendName, TEST_SEND_STATEMENT } from './wa-c-copy';

export interface CampaignInput {
  name?: string;
  audience?: CampaignAudience;
  template?: { name: string; language: string; id?: string | null } | null;
  variables?: Record<string, CampaignVariable>;
  draftedFrom?: string | null;
}

/** Most people a preview checks one by one; a larger audience is estimated from them. */
const PREVIEW_SAMPLE = 2000;

/**
 * WA-C §1–2: WhatsApp campaigns. A campaign is built as a draft (audience, approved marketing
 * template, details), previewed (who gets it, who is skipped and why, the cost), tested on the
 * owner's own number, then sent now or at a time in the assistant's zone. Every message goes
 * through WA-B's `OutboundSender`, keyed `campaign:<campaign>:<contact>`, so its checks, pacing,
 * daily limit and never-twice rule all hold. The minute job feeds recipients and pauses a campaign
 * whose failures pass 10% (or when Meta flags the number's quality).
 */
@Injectable()
export class CampaignsService {
  private readonly logger = LoggerService.getInstance(CampaignsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly segments: SegmentService,
    private readonly sender: OutboundSenderService,
    private readonly templates: MessageTemplatesService,
    private readonly numbers: OutboundNumberService,
    private readonly contacts: ContactsService,
    private readonly ledger: ConsentLedgerService,
    @Optional() private readonly config?: ConfigService,
    @Optional()
    @Inject(CREDITS_STATE)
    private readonly credits?: CreditsStateProvider,
    @Optional() private readonly catalogue?: BillingCatalogueService,
  ) {}

  // ─────────────────────────────────────────────────────────── drafts

  async list(chatbotId: string): Promise<CampaignView[]> {
    const rows: CampaignRow[] = await this.dataSource.query(
      `SELECT * FROM wa_campaigns WHERE chatbot_id = $1 ORDER BY "createdAt" DESC LIMIT 200`,
      [chatbotId],
    );
    return rows.map(viewOf);
  }

  async get(chatbotId: string, id: string): Promise<CampaignView> {
    return viewOf(await this.row(chatbotId, id));
  }

  async create(
    chatbotId: string,
    input: CampaignInput,
    userId?: number,
  ): Promise<CampaignView> {
    const name = (input.name ?? '').trim();
    if (!name) {
      throw new BadRequestException({
        errorCode: 'name_required',
        message: 'Give the campaign a name.',
      });
    }
    const [row]: CampaignRow[] = await this.dataSource.query(
      `INSERT INTO wa_campaigns
         (chatbot_id, name, audience, template_name, template_language, template_id, variables,
          drafted_from, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        chatbotId,
        name.slice(0, 120),
        JSON.stringify(cleanAudience(input.audience)),
        input.template?.name ?? null,
        input.template?.language ?? null,
        input.template?.id ?? null,
        JSON.stringify(cleanVariables(input.variables)),
        input.draftedFrom?.slice(0, 2000) ?? null,
        userId ?? null,
      ],
    );
    return viewOf(row);
  }

  async update(
    chatbotId: string,
    id: string,
    input: CampaignInput,
  ): Promise<CampaignView> {
    const current = await this.row(chatbotId, id);
    if (current.status !== 'draft') throw notDraft();
    const name = input.name !== undefined ? input.name.trim() : current.name;
    if (!name) {
      throw new BadRequestException({
        errorCode: 'name_required',
        message: 'Give the campaign a name.',
      });
    }
    const template =
      input.template !== undefined
        ? input.template
        : current.template_name
          ? {
              name: current.template_name,
              language: current.template_language ?? 'en',
              id: current.template_id,
            }
          : null;
    const [row] = await this.updated<CampaignRow>(
      `UPDATE wa_campaigns
          SET name = $3, audience = $4, template_name = $5, template_language = $6,
              template_id = $7, variables = $8, preview = NULL, "updatedAt" = now()
        WHERE id = $1 AND chatbot_id = $2 AND status = 'draft'
        RETURNING *`,
      [
        id,
        chatbotId,
        name.slice(0, 120),
        JSON.stringify(
          input.audience !== undefined
            ? cleanAudience(input.audience)
            : current.audience,
        ),
        template?.name ?? null,
        template?.language ?? null,
        template?.id ?? null,
        JSON.stringify(
          input.variables !== undefined
            ? cleanVariables(input.variables)
            : current.variables,
        ),
      ],
    );
    if (!row) throw notDraft();
    return viewOf(row);
  }

  async remove(chatbotId: string, id: string): Promise<void> {
    const current = await this.row(chatbotId, id);
    if (current.status !== 'draft') throw notDraft();
    await this.dataSource.query(
      `DELETE FROM wa_campaigns WHERE id = $1 AND chatbot_id = $2 AND status = 'draft'`,
      [id, chatbotId],
    );
  }

  // ─────────────────────────────────────────────────────────── preview

  /**
   * Who would get it and who is skipped (and why), the template's category, and the cost in
   * rupees and dollars against the credits. Nothing is sent or written except the snapshot.
   */
  async preview(
    chatbotId: string,
    id: string,
    now = new Date(),
  ): Promise<CampaignPreview> {
    const campaign = await this.row(chatbotId, id);
    const at =
      campaign.scheduled_at && campaign.scheduled_at > now
        ? new Date(campaign.scheduled_at)
        : now;
    const preview = await this.previewOf(campaign, at, now);
    if (campaign.status === 'draft') {
      await this.dataSource.query(
        `UPDATE wa_campaigns SET preview = $2, "updatedAt" = now() WHERE id = $1`,
        [id, JSON.stringify(preview)],
      );
    }
    return preview;
  }

  private async previewOf(
    campaign: CampaignRow,
    at: Date,
    now: Date,
  ): Promise<CampaignPreview> {
    const { template, problem } = await this.templateFor(campaign);
    const contactIds = await this.audienceOf(campaign);
    const skipped: Partial<Record<CampaignSkip, number>> = {};
    const bump = (reason: CampaignSkip, n = 1) => {
      skipped[reason] = (skipped[reason] ?? 0) + n;
    };
    const { unique, duplicates } = await this.withoutRepeats(
      campaign.chatbot_id,
      contactIds,
    );
    if (duplicates.length) bump('duplicate', duplicates.length);

    const sample = unique.slice(0, PREVIEW_SAMPLE);
    let willSend = 0;
    let waitForQuietHours = 0;
    let quietUntil: Date | null = null;
    let costUsdMicros = 0;
    for (const contactId of sample) {
      if (!template) break;
      const check = await this.sender.check(
        this.requestFor(campaign, contactId, template, {}),
        at,
      );
      if (check.outcome === 'skip') {
        bump(check.reason);
        continue;
      }
      if (check.outcome === 'fail') {
        bump('failed_check');
        continue;
      }
      willSend += 1;
      if (check.outcome === 'defer') {
        waitForQuietHours += 1;
        if (!quietUntil || check.until > quietUntil) quietUntil = check.until;
        continue;
      }
      costUsdMicros += await this.priceOf(check.address, now);
    }
    if (unique.length > sample.length && sample.length) {
      // Larger audiences: the sample's shares applied to the rest.
      const scale = unique.length / sample.length;
      willSend = Math.round(willSend * scale);
      waitForQuietHours = Math.round(waitForQuietHours * scale);
      costUsdMicros = Math.round(costUsdMicros * scale);
      for (const key of Object.keys(skipped) as CampaignSkip[]) {
        if (key !== 'duplicate')
          skipped[key] = Math.round((skipped[key] ?? 0) * scale);
      }
    }
    if (!template && unique.length)
      bump('template_not_approved', unique.length);

    const rate = await inrPerUsd(this.dataSource, this.config);
    const credits = this.credits
      ? await this.credits.creditsAvailable({
          chatbotId: campaign.chatbot_id,
          for: 'customers',
        })
      : { available: true };
    return {
      audience: contactIds.length,
      willSend,
      waitForQuietHours,
      quietUntil: quietUntil ? quietUntil.toISOString() : null,
      skipped,
      category: template?.category ?? null,
      templateProblem: problem,
      costUsdMicros,
      costInr:
        rate !== null ? Math.round((costUsdMicros / 1_000_000) * rate) : null,
      inrPerUsd: rate,
      credits: {
        available: credits.available,
        remainingUsd: credits.budgetRemainingUsd ?? null,
      },
      overDailyLimit: Math.max(
        0,
        willSend - (await this.dailyRoomFor(campaign.chatbot_id, now)),
      ),
      at: now.toISOString(),
    };
  }

  // ─────────────────────────────────────────────────────────── test send

  /**
   * For the test button: the last four digits of the caller's own phone (and its country code),
   * and whether the assistant has a WhatsApp number to send from.
   */
  async testTarget(
    chatbotId: string,
    userId: number | undefined,
  ): Promise<{
    last4: string | null;
    countryCode: string | null;
    hasNumber: boolean;
    timeZone: string;
  }> {
    const phone = await this.testNumber(userId);
    const number = await this.numbers.forChatbot(chatbotId);
    return {
      last4: phone ? phone.slice(-4) : null,
      countryCode:
        phone && phone.length > 10 ? phone.slice(0, phone.length - 10) : null,
      hasNumber: !!number,
      timeZone: await this.zoneOf(chatbotId),
    };
  }

  /** "2026-12-05T09:00" on the assistant's clock, as an instant. */
  async atLocalTime(chatbotId: string, local: string): Promise<Date> {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(local);
    if (!m) {
      throw new BadRequestException({
        errorCode: 'bad_time',
        message: 'Choose a date and time.',
      });
    }
    return atLocal(
      await this.zoneOf(chatbotId),
      m[1],
      Number(m[2]) * 60 + Number(m[3]),
    );
  }

  private async zoneOf(chatbotId: string): Promise<string> {
    const [bot]: { settings: Record<string, unknown> | null }[] =
      await this.dataSource.query(
        `SELECT settings FROM chatbots WHERE id = $1`,
        [chatbotId],
      );
    return assistantZone(
      (bot?.settings ?? {}) as Parameters<typeof assistantZone>[0],
    );
  }

  /** The owner's own account phone, shown on the button as its last four digits. */
  async testNumber(userId: number | undefined): Promise<string | null> {
    if (!userId) return null;
    const [user]: { phone: string | null }[] = await this.dataSource.query(
      `SELECT phone FROM users WHERE id = $1`,
      [userId],
    );
    return user?.phone ? normaliseImportPhone(user.phone) : null;
  }

  /**
   * "Send a test to my number": the campaign, once, to the owner's own phone, through every check
   * the real send passes. Pressing it records the owner's opt-in for campaigns on that number.
   */
  async testSend(
    chatbotId: string,
    id: string,
    userId: number | undefined,
  ): Promise<SendResult> {
    const campaign = await this.row(chatbotId, id);
    const phone = await this.testNumber(userId);
    if (!phone) {
      throw new BadRequestException({
        errorCode: 'no_account_phone',
        message:
          'Add your phone number to your account to send yourself a test.',
      });
    }
    const { template, problem } = await this.templateFor(campaign);
    if (!template) throw templateProblem(problem);
    assertVariables(template, campaign.variables);
    const contact = await this.contacts.ensureContact(chatbotId, phone);
    if (!contact) {
      throw new BadRequestException({
        errorCode: 'no_whatsapp_number',
        message: 'This assistant has no WhatsApp number connected.',
      });
    }
    const state = await this.ledger.stateFor(
      chatbotId,
      contact.contactId,
      'campaign',
    );
    if (state !== 'opted_in' && !contact.optedOut) {
      await this.ledger.record({
        chatbotId,
        contactId: contact.contactId,
        kind: 'opt_in',
        purposes: ['campaign'],
        how: 'owner',
        statement: TEST_SEND_STATEMENT,
        recordedByUserId: userId ?? null,
      });
    }
    const [{ n }]: { n: number }[] = await this.dataSource.query(
      `SELECT count(*)::int AS n FROM wa_outbound_sends
        WHERE campaign_id = $1 AND idempotency_key LIKE 'campaign-test:%'`,
      [id],
    );
    const variables = await this.variablesFor(campaign, contact.contactId);
    return this.sender.send({
      ...this.requestFor(campaign, contact.contactId, template, variables),
      idempotencyKey: `campaign-test:${id}:${n + 1}`,
    });
  }

  // ─────────────────────────────────────────────────────────── send

  /**
   * Send now, or at `scheduledAt`. The preview the owner saw is kept with the campaign. Nothing goes
   * out here: the minute job writes the recipients once and feeds them to the send engine.
   */
  async send(
    chatbotId: string,
    id: string,
    scheduledAt: Date | null,
    now = new Date(),
  ): Promise<CampaignView> {
    const campaign = await this.row(chatbotId, id);
    if (campaign.status !== 'draft') throw notDraft();
    const { template, problem } = await this.templateFor(campaign);
    if (!template) throw templateProblem(problem);
    assertVariables(template, campaign.variables);
    if (scheduledAt && scheduledAt.getTime() <= now.getTime() - 60_000) {
      throw new BadRequestException({
        errorCode: 'time_passed',
        message: 'That time has passed. Choose a later one, or send now.',
      });
    }
    const preview = await this.previewOf(
      campaign,
      scheduledAt && scheduledAt > now ? scheduledAt : now,
      now,
    );
    const later = !!scheduledAt && scheduledAt > now;
    const [row] = await this.updated<CampaignRow>(
      `UPDATE wa_campaigns
          SET status = $3, scheduled_at = $4, started_at = $5, preview = $6, template_id = $7,
              "updatedAt" = now()
        WHERE id = $1 AND chatbot_id = $2 AND status = 'draft'
        RETURNING *`,
      [
        id,
        chatbotId,
        later ? 'scheduled' : 'sending',
        later ? scheduledAt : now,
        later ? null : now,
        JSON.stringify(preview),
        template.id,
      ],
    );
    if (!row) throw notDraft();
    if (!later) await this.materialise(row);
    return viewOf(row);
  }

  async pause(chatbotId: string, id: string): Promise<CampaignView> {
    return this.setPaused(chatbotId, id, 'owner');
  }

  async resume(chatbotId: string, id: string): Promise<CampaignView> {
    const [row] = await this.updated<CampaignRow>(
      `UPDATE wa_campaigns
          SET status = CASE WHEN started_at IS NULL THEN 'scheduled' ELSE 'sending' END,
              paused_at = NULL, paused_reason = NULL, "updatedAt" = now()
        WHERE id = $1 AND chatbot_id = $2 AND status = 'paused'
        RETURNING *`,
      [id, chatbotId],
    );
    if (!row) await this.conflict(chatbotId, id, 'not_paused');
    return viewOf(row);
  }

  /** Stop for good: recipients not yet sent are dropped, and their waiting sends skipped. */
  async cancel(chatbotId: string, id: string): Promise<CampaignView> {
    const [row] = await this.updated<CampaignRow>(
      `UPDATE wa_campaigns
          SET status = 'cancelled', finished_at = now(), "updatedAt" = now()
        WHERE id = $1 AND chatbot_id = $2 AND status IN ('scheduled', 'sending', 'paused')
        RETURNING *`,
      [id, chatbotId],
    );
    if (!row) await this.conflict(chatbotId, id, 'not_running');
    await this.dataSource.query(
      `UPDATE wa_outbound_sends
          SET status = 'skipped', skip_reason = 'campaign_cancelled', "updatedAt" = now()
        WHERE campaign_id = $1 AND status = 'queued'`,
      [id],
    );
    await this.dataSource.query(
      `UPDATE wa_campaign_recipients
          SET status = 'skipped', skip_reason = 'campaign_cancelled', "updatedAt" = now()
        WHERE campaign_id = $1 AND status = 'pending'`,
      [id],
    );
    return viewOf(row);
  }

  /** A new draft for the people the campaign reached who haven't read it. */
  async resendToNonReaders(
    chatbotId: string,
    id: string,
    userId?: number,
  ): Promise<CampaignView> {
    const campaign = await this.row(chatbotId, id);
    if (!['sending', 'paused', 'done'].includes(campaign.status)) {
      throw new ConflictException({
        errorCode: 'not_sent',
        message: 'Only a campaign that has been sent can be sent again.',
      });
    }
    const view = await this.create(
      chatbotId,
      {
        name: resendName(campaign.name),
        audience: { notReadFrom: campaign.id },
        template: campaign.template_name
          ? {
              name: campaign.template_name,
              language: campaign.template_language ?? 'en',
              id: campaign.template_id,
            }
          : null,
        variables: campaign.variables,
      },
      userId,
    );
    await this.dataSource.query(
      `UPDATE wa_campaigns SET parent_campaign_id = $2 WHERE id = $1`,
      [view.id, campaign.id],
    );
    return { ...view, parentCampaignId: campaign.id };
  }

  // ─────────────────────────────────────────────────────────── the minute job

  /**
   * Start scheduled campaigns that are due, feed sending ones to the send engine, pause any whose
   * failures pass the threshold, and finish those with nothing left.
   */
  async runDue(now = new Date()): Promise<void> {
    if (!switchOn(this.config, SWITCHES.campaigns)) return;
    const due = await this.updated<CampaignRow>(
      `UPDATE wa_campaigns
          SET status = 'sending', started_at = now(), "updatedAt" = now()
        WHERE status = 'scheduled' AND scheduled_at <= $1
        RETURNING *`,
      [now],
    );
    for (const campaign of due) {
      await this.guard(campaign.id, () => this.materialise(campaign));
    }
    const sending: CampaignRow[] = await this.dataSource.query(
      `SELECT * FROM wa_campaigns WHERE status = 'sending' ORDER BY started_at`,
    );
    for (const campaign of sending) {
      await this.guard(campaign.id, async () => {
        await this.feed(campaign, now);
        if (await this.failingTooOften(campaign.id)) {
          await this.setPaused(campaign.chatbot_id, campaign.id, 'failures');
          return;
        }
        await this.finishIfDone(campaign.id);
      });
    }
  }

  /** The webhook's quality and account warnings: pause the flagged account's campaigns. */
  async recordQuality(body: unknown): Promise<number> {
    const warnings = parseQualityWarnings(body);
    if (!warnings.length) return 0;
    this.logger.warn(
      `[WA-C] WhatsApp warning: ${warnings.map((w) => `${w.field}:${w.event}`).join(', ')}`,
    );
    return this.pauseForQuality([...new Set(warnings.map((w) => w.wabaId))]);
  }

  /** Pause every running campaign on a WhatsApp business account Meta flagged. */
  async pauseForQuality(wabaIds: string[]): Promise<number> {
    if (!wabaIds.length) return 0;
    const running: { id: string; chatbot_id: string }[] =
      await this.dataSource.query(
        `SELECT id, chatbot_id FROM wa_campaigns WHERE status IN ('scheduled', 'sending')`,
      );
    let paused = 0;
    for (const campaign of running) {
      const number = await this.numbers.forChatbot(campaign.chatbot_id);
      if (!number || !wabaIds.includes(number.wabaId)) continue;
      await this.setPaused(campaign.chatbot_id, campaign.id, 'quality');
      paused += 1;
    }
    return paused;
  }

  /** The recipients, written once: the audience at the moment it starts, repeats skipped. */
  private async materialise(campaign: CampaignRow): Promise<void> {
    const ids = await this.audienceOf(campaign);
    const { unique, duplicates } = await this.withoutRepeats(
      campaign.chatbot_id,
      ids,
    );
    for (let i = 0; i < unique.length; i += 1000) {
      await this.dataSource.query(
        `INSERT INTO wa_campaign_recipients (campaign_id, contact_id)
         SELECT $1, unnest($2::uuid[])
         ON CONFLICT (campaign_id, contact_id) DO NOTHING`,
        [campaign.id, unique.slice(i, i + 1000)],
      );
    }
    if (duplicates.length) {
      await this.dataSource.query(
        `INSERT INTO wa_campaign_recipients (campaign_id, contact_id, status, skip_reason)
         SELECT $1, unnest($2::uuid[]), 'skipped', 'duplicate'
         ON CONFLICT (campaign_id, contact_id) DO NOTHING`,
        [campaign.id, duplicates],
      );
    }
  }

  /**
   * Hand pending recipients to the send engine. Each goes queued (due a second from now), so WA-B's
   * own job sends them at its pace (60 a minute per assistant, the daily limit, quiet hours).
   */
  private async feed(campaign: CampaignRow, now: Date): Promise<void> {
    const { template } = await this.templateFor(campaign);
    const pending: { id: string; contact_id: string }[] =
      await this.dataSource.query(
        `SELECT id, contact_id FROM wa_campaign_recipients
          WHERE campaign_id = $1 AND status = 'pending'
          ORDER BY "createdAt", id LIMIT $2`,
        [campaign.id, FEED_PER_TICK],
      );
    for (const recipient of pending) {
      if (!template) {
        await this.dataSource.query(
          `UPDATE wa_campaign_recipients
              SET status = 'skipped', skip_reason = 'template_not_approved', "updatedAt" = now()
            WHERE id = $1`,
          [recipient.id],
        );
        continue;
      }
      const variables = await this.variablesFor(campaign, recipient.contact_id);
      const result = await this.sender.send({
        ...this.requestFor(campaign, recipient.contact_id, template, variables),
        notBefore: new Date(now.getTime() + 1000),
      });
      await this.dataSource.query(
        `UPDATE wa_campaign_recipients
            SET status = 'enqueued', send_id = $2, "updatedAt" = now()
          WHERE id = $1`,
        [recipient.id, result.sendId],
      );
    }
  }

  /** More than 10% of what was tried failed (at Meta or after), once at least 20 were tried. */
  private async failingTooOften(campaignId: string): Promise<boolean> {
    const [counts]: { tried: number; failed: number }[] =
      await this.dataSource.query(
        `SELECT count(*) FILTER (WHERE s.status IN ('sent', 'failed'))::int AS tried,
                count(*) FILTER (WHERE s.status = 'failed' OR st.status = 'failed')::int AS failed
           FROM wa_outbound_sends s
           LEFT JOIN wa_message_statuses st ON st.provider_message_id = s.provider_message_id
          WHERE s.campaign_id = $1 AND s.idempotency_key LIKE 'campaign:%'`,
        [campaignId],
      );
    return (
      !!counts &&
      counts.tried >= AUTO_PAUSE.min &&
      counts.failed / counts.tried > AUTO_PAUSE.failedShare
    );
  }

  private async finishIfDone(campaignId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE wa_campaigns k
          SET status = 'done', finished_at = now(), "updatedAt" = now()
        WHERE k.id = $1 AND k.status = 'sending'
          AND NOT EXISTS (SELECT 1 FROM wa_campaign_recipients r
                           WHERE r.campaign_id = k.id AND r.status = 'pending')
          AND NOT EXISTS (SELECT 1 FROM wa_outbound_sends s
                           WHERE s.campaign_id = k.id AND s.status IN ('queued', 'sending')
                             AND s.idempotency_key LIKE 'campaign:%')`,
      [campaignId],
    );
  }

  private async setPaused(
    chatbotId: string,
    id: string,
    reason: PauseReason,
  ): Promise<CampaignView> {
    const [row] = await this.updated<CampaignRow>(
      `UPDATE wa_campaigns
          SET status = 'paused', paused_at = now(), paused_reason = $3, "updatedAt" = now()
        WHERE id = $1 AND chatbot_id = $2 AND status IN ('scheduled', 'sending')
        RETURNING *`,
      [id, chatbotId, reason],
    );
    if (!row) await this.conflict(chatbotId, id, 'not_running');
    if (reason !== 'owner') {
      this.logger.warn(`[WA-C] campaign ${id} paused: ${reason}`);
    }
    return viewOf(row);
  }

  // ─────────────────────────────────────────────────────────── results

  async results(chatbotId: string, id: string): Promise<CampaignResults> {
    await this.row(chatbotId, id);
    const rows = await this.recipientRows(id, 100_000);
    const out: CampaignResults = {
      recipients: rows.length,
      sent: 0,
      delivered: 0,
      read: 0,
      replied: 0,
      optedOut: 0,
      failed: 0,
      waiting: 0,
      skipped: {},
      failedReasons: [],
      costUsdMicros: 0,
    };
    const reasons = new Map<string, number>();
    for (const r of rows) {
      const view = recipientView(r);
      if (view.state === 'skipped') {
        const key = view.skipReason ?? 'unknown';
        out.skipped[key] = (out.skipped[key] ?? 0) + 1;
      } else if (view.state === 'queued') out.waiting += 1;
      else if (view.state === 'failed') {
        out.failed += 1;
        const reason = view.failedReason ?? failedSendReason(null);
        reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
      }
      if (view.sentAt) out.sent += 1;
      if (view.deliveredAt || view.readAt) out.delivered += 1;
      if (view.readAt) out.read += 1;
      if (view.repliedAt) out.replied += 1;
      if (view.optedOutAt) out.optedOut += 1;
      out.costUsdMicros += Number(r.cost_estimate_micros ?? 0);
    }
    out.failedReasons = [...reasons.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);
    return out;
  }

  async recipients(
    chatbotId: string,
    id: string,
    limit = 500,
  ): Promise<CampaignRecipientView[]> {
    await this.row(chatbotId, id);
    return (await this.recipientRows(id, limit)).map(recipientView);
  }

  private async recipientRows(
    campaignId: string,
    limit: number,
  ): Promise<RecipientRow[]> {
    return this.dataSource.query(
      `SELECT r.contact_id, r.status AS recipient_status, r.skip_reason AS recipient_skip,
              s.status AS send_status, s.skip_reason, s.failure_reason, s.failure_code,
              s.sent_at, s.cost_estimate_micros,
              st.status AS delivery, st.delivered_at, st.read_at, st.failed_at, st.error_code,
              c.display_name,
              COALESCE(w.phone_last4,
                       (SELECT right(i.external_id, 4) FROM chatbot_contact_identities i
                         WHERE i.contact_id = r.contact_id AND i.channel = 'whatsapp' LIMIT 1))
                AS last4,
              (SELECT min(m."createdAt") FROM wa_messages m
                WHERE m.contact_id = wm.contact_id AND m.direction = 'inbound'
                  AND m."createdAt" > s.sent_at
                  AND m."createdAt" < s.sent_at + interval '7 days') AS replied_at,
              (SELECT min(k."createdAt") FROM contact_consents k
                WHERE k.chatbot_id = s.chatbot_id AND k.contact_id = r.contact_id
                  AND k.kind = 'opt_out' AND k."createdAt" > s.sent_at
                  AND ('campaign' = ANY(k.purposes) OR '*' = ANY(k.purposes))) AS opted_out_at
         FROM wa_campaign_recipients r
         LEFT JOIN wa_outbound_sends s ON s.id = r.send_id
         LEFT JOIN wa_messages wm ON wm.id = s.wa_message_id
         LEFT JOIN wa_contacts w ON w.id = wm.contact_id
         LEFT JOIN wa_message_statuses st ON st.provider_message_id = s.provider_message_id
         LEFT JOIN chatbot_contacts c ON c.id = r.contact_id
        WHERE r.campaign_id = $1
        ORDER BY r."createdAt", r.id
        LIMIT $2`,
      [campaignId, limit],
    );
  }

  // ─────────────────────────────────────────────────────────── helpers

  private async row(chatbotId: string, id: string): Promise<CampaignRow> {
    const [row]: CampaignRow[] = await this.dataSource.query(
      `SELECT * FROM wa_campaigns WHERE id = $1 AND chatbot_id = $2`,
      [id, chatbotId],
    );
    if (!row) {
      throw new NotFoundException({
        errorCode: 'campaign_not_found',
        message: 'Campaign not found.',
      });
    }
    return row;
  }

  private async conflict(
    chatbotId: string,
    id: string,
    errorCode: string,
  ): Promise<never> {
    await this.row(chatbotId, id);
    throw new ConflictException({
      errorCode,
      message: 'The campaign has changed. Refresh to see where it is.',
    });
  }

  /** The approved marketing template a campaign needs, or why it can't use its choice. */
  private async templateFor(campaign: CampaignRow): Promise<{
    template: MessageTemplateView | null;
    problem: CampaignPreview['templateProblem'];
  }> {
    if (!campaign.template_name)
      return { template: null, problem: 'not_chosen' };
    const number = await this.numbers.forChatbot(campaign.chatbot_id);
    const found = number
      ? await this.templates.findApproved(number.wabaId, {
          name: campaign.template_name,
          language: campaign.template_language ?? 'en',
          ...(campaign.template_id ? { id: campaign.template_id } : {}),
        })
      : null;
    if (!found) return { template: null, problem: 'not_approved' };
    if (found.category !== 'MARKETING')
      return { template: null, problem: 'not_marketing' };
    return { template: found, problem: null };
  }

  /** The audience's contacts: a segment of people opted in for campaigns, or a re-send's. */
  private async audienceOf(campaign: CampaignRow): Promise<string[]> {
    const audience = campaign.audience ?? {};
    if (audience.notReadFrom) {
      const rows: { contact_id: string }[] = await this.dataSource.query(
        `SELECT r.contact_id
           FROM wa_campaign_recipients r
           JOIN wa_campaigns k ON k.id = r.campaign_id AND k.chatbot_id = $2
           JOIN wa_outbound_sends s ON s.id = r.send_id AND s.status = 'sent'
           LEFT JOIN wa_message_statuses st ON st.provider_message_id = s.provider_message_id
          WHERE r.campaign_id = $1 AND st.read_at IS NULL
            AND COALESCE(st.status, 'sent') <> 'failed'
          ORDER BY r."createdAt", r.id`,
        [audience.notReadFrom, campaign.chatbot_id],
      );
      return rows.map((r) => r.contact_id);
    }
    const segment: CampaignAudience = { ...audience };
    delete segment.notReadFrom;
    return this.segments.contactIds(campaign.chatbot_id, segment);
  }

  /** One message per WhatsApp number: a second contact with the same number is a repeat. */
  private async withoutRepeats(
    chatbotId: string,
    contactIds: string[],
  ): Promise<{ unique: string[]; duplicates: string[] }> {
    if (!contactIds.length) return { unique: [], duplicates: [] };
    const rows: { contact_id: string; external_id: string }[] =
      await this.dataSource.query(
        `SELECT contact_id, external_id FROM chatbot_contact_identities
          WHERE chatbot_id = $1 AND channel = 'whatsapp' AND contact_id = ANY($2::uuid[])`,
        [chatbotId, contactIds],
      );
    const numberOf = new Map<string, string>();
    for (const r of rows) {
      if (!numberOf.has(r.contact_id))
        numberOf.set(r.contact_id, r.external_id);
    }
    const seen = new Set<string>();
    const unique: string[] = [];
    const duplicates: string[] = [];
    for (const id of contactIds) {
      const number = numberOf.get(id);
      if (number && seen.has(number)) {
        duplicates.push(id);
        continue;
      }
      if (number) seen.add(number);
      unique.push(id);
    }
    return { unique, duplicates };
  }

  private requestFor(
    campaign: CampaignRow,
    contactId: string,
    template: MessageTemplateView,
    variables: Record<string, string>,
  ): SendRequest {
    return {
      chatbotId: campaign.chatbot_id,
      contactId,
      purpose: 'campaign',
      template: {
        name: template.name,
        language: template.language,
        id: template.id,
      },
      variables,
      idempotencyKey: `campaign:${campaign.id}:${contactId}`,
      campaignId: campaign.id,
    };
  }

  /** Each `{{n}}` for one person: the owner's words, or their name, or the assistant's. */
  private async variablesFor(
    campaign: CampaignRow,
    contactId: string,
  ): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    const language = (campaign.template_language ?? 'en').startsWith('hi')
      ? 'hi'
      : 'en';
    let names: { person: string | null; bot: string } | null = null;
    const load = async () => {
      if (names) return names;
      const [row]: { person: string | null; bot: string }[] =
        await this.dataSource.query(
          `SELECT c.display_name AS person, b.name AS bot
             FROM chatbots b LEFT JOIN chatbot_contacts c ON c.id = $2
            WHERE b.id = $1`,
          [campaign.chatbot_id, contactId],
        );
      names = row ?? { person: null, bot: '' };
      return names;
    };
    for (const [n, value] of Object.entries(campaign.variables ?? {})) {
      if ('text' in value) {
        if (value.text.trim()) out[n] = value.text.trim();
        continue;
      }
      const { person, bot } = await load();
      out[n] =
        value.source === 'person_name'
          ? person?.trim() || PERSON_NAME_FALLBACK[language]
          : bot;
    }
    return out;
  }

  private async priceOf(address: string, at: Date): Promise<number> {
    const country = countryOf(address);
    if (!country || !this.catalogue) return 0;
    try {
      const rate = await this.catalogue.whatsAppRateAt(
        country,
        'marketing',
        at,
      );
      return Number(rate?.priceMicros ?? 0);
    } catch {
      return 0;
    }
  }

  /** Templates the number may still send today (WA-B's rolling 24-hour count). */
  private async dailyRoomFor(chatbotId: string, now: Date): Promise<number> {
    const number = await this.numbers.forChatbot(chatbotId);
    if (!number) return 0;
    const configured = Number(number.settings?.dailyLimit);
    const limit =
      Number.isFinite(configured) && configured > 0
        ? configured
        : DEFAULT_DAILY_LIMIT;
    const [{ n }]: { n: number }[] = await this.dataSource.query(
      `SELECT count(*)::int AS n FROM wa_outbound_sends
        WHERE status = 'sent' AND used_template
          AND business_number_id IS NOT DISTINCT FROM $1 AND sent_at > $2`,
      [number.businessNumberId, new Date(now.getTime() - 24 * 3600_000)],
    );
    return Math.max(0, limit - n);
  }

  /** The rows an UPDATE … RETURNING gave (TypeORM answers `[rows, count]` for an UPDATE). */
  private async updated<T>(sql: string, params: unknown[]): Promise<T[]> {
    return firstRows<T>(await this.dataSource.query(sql, params));
  }

  private async guard(id: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.logger.warn(
        `[WA-C] campaign ${id}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
}

interface RecipientRow {
  contact_id: string;
  recipient_status: string;
  recipient_skip: string | null;
  send_status: string | null;
  skip_reason: string | null;
  failure_reason: string | null;
  failure_code: number | null;
  sent_at: Date | null;
  cost_estimate_micros: number | null;
  delivery: string | null;
  delivered_at: Date | null;
  read_at: Date | null;
  failed_at: Date | null;
  error_code: number | null;
  display_name: string | null;
  last4: string | null;
  replied_at: Date | null;
  opted_out_at: Date | null;
}

function recipientView(r: RecipientRow): CampaignRecipientView {
  let state: string;
  let failedReason: string | null = null;
  if (r.recipient_status === 'skipped') state = 'skipped';
  else if (r.recipient_status === 'pending') state = 'queued';
  else if (r.send_status === 'skipped') state = 'skipped';
  else if (r.send_status === 'failed' || r.send_status === 'uncertain') {
    state = 'failed';
    failedReason = r.failure_reason;
  } else if (r.delivery === 'failed') {
    state = 'failed';
    failedReason = failedSendReason(r.error_code);
  } else if (r.read_at) state = 'read';
  else if (r.delivered_at) state = 'delivered';
  else if (r.send_status === 'sent') state = 'sent';
  else state = 'queued';
  return {
    contactId: r.contact_id,
    name: r.display_name,
    last4: r.last4,
    state,
    skipReason:
      state === 'skipped' ? (r.recipient_skip ?? r.skip_reason) : null,
    failedReason,
    sentAt: r.sent_at,
    deliveredAt: r.delivered_at,
    readAt: r.read_at,
    repliedAt: r.replied_at,
    optedOutAt: r.opted_out_at,
  };
}

function viewOf(row: CampaignRow): CampaignView {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    audience: row.audience ?? {},
    template: row.template_name
      ? {
          name: row.template_name,
          language: row.template_language ?? 'en',
          id: row.template_id,
        }
      : null,
    variables: row.variables ?? {},
    scheduledAt: row.scheduled_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    pausedAt: row.paused_at,
    pausedReason: row.paused_reason,
    preview: row.preview,
    parentCampaignId: row.parent_campaign_id,
    draftedFrom: row.drafted_from,
    createdAt: row.createdAt,
  };
}

/** Only the parts of an audience a segment understands, cleaned. */
export function cleanAudience(
  audience: CampaignAudience | undefined,
): CampaignAudience {
  const out: CampaignAudience = {};
  if (!audience) return out;
  const tags = (audience.tags ?? [])
    .map((t) => String(t).trim())
    .filter(Boolean)
    .slice(0, 20);
  if (tags.length) out.tags = tags;
  if (audience.listEntries?.collectionKey) {
    out.listEntries = {
      collectionKey: String(audience.listEntries.collectionKey),
      ...(audience.listEntries.statuses?.length
        ? { statuses: audience.listEntries.statuses.map(String).slice(0, 20) }
        : {}),
      ...(audience.listEntries.startsOn &&
      /^\d{4}-\d{2}-\d{2}$/.test(audience.listEntries.startsOn)
        ? { startsOn: audience.listEntries.startsOn }
        : {}),
    };
  }
  const days = Number(audience.lastChatWithinDays);
  if (Number.isFinite(days) && days > 0)
    out.lastChatWithinDays = Math.min(365, Math.floor(days));
  if (audience.notReadFrom) out.notReadFrom = String(audience.notReadFrom);
  return out;
}

export function cleanVariables(
  variables: Record<string, CampaignVariable> | undefined,
): Record<string, CampaignVariable> {
  const out: Record<string, CampaignVariable> = {};
  for (const [n, value] of Object.entries(variables ?? {})) {
    if (!/^\d{1,2}$/.test(n) || !value) continue;
    if ('source' in value) {
      if (
        ['person_name', 'assistant_name', 'organisation_name'].includes(
          value.source,
        )
      )
        out[n] = { source: value.source };
    } else if (typeof value.text === 'string') {
      out[n] = { text: value.text.slice(0, 200) };
    }
  }
  return out;
}

/** The template's details all have a value (the owner's words or a fact). */
export function missingVariables(
  template: MessageTemplateView,
  variables: Record<string, CampaignVariable>,
): number[] {
  const missing: number[] = [];
  for (let n = 1; n <= variableCount(template.content.body); n++) {
    const v = variables[String(n)];
    if (!v || ('text' in v && !v.text.trim())) missing.push(n);
  }
  return missing;
}

function assertVariables(
  template: MessageTemplateView,
  variables: Record<string, CampaignVariable>,
): void {
  const missing = missingVariables(template, variables ?? {});
  if (missing.length) {
    throw new BadRequestException({
      errorCode: 'details_missing',
      message: `Fill in every detail of the template (${missing
        .map((n) => `{{${n}}}`)
        .join(', ')}).`,
    });
  }
}

const notDraft = () =>
  new ConflictException({
    errorCode: 'not_draft',
    message: 'Only a draft can be changed. This campaign has already started.',
  });

const templateProblem = (problem: CampaignPreview['templateProblem']) =>
  new BadRequestException({
    errorCode: `template_${problem ?? 'not_chosen'}`,
    message:
      problem === 'not_marketing'
        ? 'Campaigns need a Marketing template approved by WhatsApp.'
        : problem === 'not_approved'
          ? 'Choose a template WhatsApp has approved.'
          : 'Choose a template.',
  });

/** The rows of an UPDATE … RETURNING (TypeORM gives `[rows, count]`). */
function firstRows<T>(result: unknown): T[] {
  if (!Array.isArray(result)) return [];
  if (Array.isArray(result[0])) return result[0] as T[];
  return result as T[];
}
