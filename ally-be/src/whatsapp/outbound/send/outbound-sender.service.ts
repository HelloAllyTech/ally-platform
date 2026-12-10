import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { assistantZone } from 'src/chatbot/agent-tools/list-tools';
import { whatsappWindowOpen } from 'src/chatbot/handover/handover';
import { SWITCHES, switchOn } from 'src/chatbot/safety/switches';
import { safetySettingsOf } from 'src/chatbot/safety/safety-settings';
import {
  followUpQuietHours,
  followUpStillSet,
} from 'src/chatbot/follow-ups/follow-ups';
import {
  CREDITS_STATE,
  CreditsStateProvider,
} from 'src/billing/service/credits-state.service';
import { BillingCatalogueService } from 'src/billing/service/billing-catalogue.service';
import { countryOf } from 'src/billing/service/whatsapp-pricing.service';
import { failedSendReason } from '../../wa-a-copy';
import { waAddressOf } from '../../util/wa-address';
import {
  WHATSAPP_PROVIDER,
  WhatsAppInteractive,
  WhatsAppProvider,
  whatsappInteractiveFits,
} from '../../type/whatsapp-provider.interface';
import { WaSharedStoreWriter } from '../../shared-store/wa-shared-store.writer';
import { ConsentLedgerService } from '../contacts/consent-ledger.service';
import { CLOSED_STATUSES } from '../contacts/segment.service';
import {
  OutboundNumber,
  OutboundNumberService,
} from '../outbound-number.service';
import {
  OutboundSender,
  SendRequest,
  SendResult,
  SkipReason,
} from '../outbound.types';
import {
  MessageTemplatesService,
  MessageTemplateView,
} from '../templates/message-templates.service';
import { sendComponents } from '../templates/meta-template';
import {
  templateParam,
  templateProblems,
  variableCount,
} from '../templates/template-limits';
import {
  CHATTING_NOW_MS,
  DEFAULT_DAILY_LIMIT,
  classifyFailure,
  quietUntil,
  retryAt,
  SEND_LEASE_MS,
  SENDS_PER_TICK_PER_NUMBER,
} from './send-rules';

/** A send's row (`wa_outbound_sends`). */
export interface SendRow {
  id: string;
  idempotency_key: string;
  chatbot_id: string;
  contact_id: string;
  purpose: SendRequest['purpose'];
  entry_id: string | null;
  campaign_id: string | null;
  template_name: string | null;
  template_language: string | null;
  template_id: string | null;
  text: string | null;
  variables: Record<string, string>;
  buttons: SendRequest['buttons'] | null;
  button_payloads: string[] | null;
  not_before: Date;
  status: 'queued' | 'sending' | 'sent' | 'skipped' | 'failed' | 'uncertain';
  skip_reason: SkipReason | null;
  deferred_for: 'quiet_hours' | 'daily_limit' | null;
  failure_code: number | null;
  failure_reason: string | null;
  attempts: number;
  provider_message_id: string | null;
  cost_estimate_micros: number | null;
  wa_message_id: string | null;
}

/** The person as the engine needs them: their WhatsApp contact on the assistant's number. */
interface Recipient {
  waContactId: string;
  address: string;
  consentStatus: string;
  blocked: boolean;
}

/** What an attempt would do, decided by the checks. */
type Decision =
  | { kind: 'fail'; reason: string }
  | { kind: 'skip'; reason: SkipReason }
  | { kind: 'defer'; until: Date; why: 'quiet_hours' | 'daily_limit' }
  | {
      kind: 'send';
      number: OutboundNumber;
      recipient: Recipient;
      template: MessageTemplateView | null;
      windowOpen: boolean;
    };

/** WA-C: a dry run's answer (`check`): what a send would do now, with nothing sent or written. */
export type SendCheck =
  | { outcome: 'fail'; reason: string }
  | { outcome: 'skip'; reason: SkipReason }
  | { outcome: 'defer'; until: Date; why: 'quiet_hours' | 'daily_limit' }
  | {
      outcome: 'send';
      address: string;
      category: string | null;
      windowOpen: boolean;
    };

/** A failure Meta's message can't explain to an owner. Plain words in `wa-b-copy.ts`. */
export const ENGINE_FAILURES = {
  variable_missing: 'variable_missing',
  template_invalid: 'template_invalid',
  no_number: 'no_number',
  uncertain: 'uncertain',
} as const;

/**
 * WA-B §3: the one send engine for every business-initiated WhatsApp message.
 *
 * `send` records the request once per idempotency key, then attempts it at once if it's due; the
 * one-minute job (`runDue`) attempts the rest. Each attempt claims the row first, then checks, in
 * order: a WhatsApp address, not blocked, not opted out, opted in for the purpose, not flagged at
 * risk in the last 24 hours, the 24-hour window (free text inside it, an approved template
 * outside it), quiet hours, credits and the number's daily limit. A skip is recorded with its
 * reason; quiet hours and the daily limit move the send later instead. Only transient failures
 * are retried, and a send whose outcome is unknown is never sent again.
 */
@Injectable()
export class OutboundSenderService implements OutboundSender {
  private readonly logger = LoggerService.getInstance(
    OutboundSenderService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly numbers: OutboundNumberService,
    private readonly templates: MessageTemplatesService,
    private readonly ledger: ConsentLedgerService,
    @Inject(WHATSAPP_PROVIDER) private readonly provider: WhatsAppProvider,
    @Optional() private readonly config?: ConfigService,
    @Optional()
    @Inject(CREDITS_STATE)
    private readonly credits?: CreditsStateProvider,
    @Optional() private readonly catalogue?: BillingCatalogueService,
    @Optional() private readonly sharedStore?: WaSharedStoreWriter,
  ) {}

  async send(request: SendRequest): Promise<SendResult> {
    const inserted: SendRow[] = await this.dataSource.query(
      `INSERT INTO wa_outbound_sends
         (idempotency_key, chatbot_id, contact_id, purpose, entry_id, campaign_id,
          template_name, template_language, template_id, text, variables, buttons,
          button_payloads, not_before)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, COALESCE($14, now()))
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING *`,
      [
        request.idempotencyKey.slice(0, 200),
        request.chatbotId,
        request.contactId,
        request.purpose,
        request.entryId ?? null,
        request.campaignId ?? null,
        request.template?.name ?? null,
        request.template?.language ?? null,
        request.template?.id ?? null,
        request.text ?? null,
        JSON.stringify(request.variables ?? {}),
        request.buttons ? JSON.stringify(request.buttons) : null,
        request.buttonPayloads ? JSON.stringify(request.buttonPayloads) : null,
        request.notBefore ?? null,
      ],
    );
    const row = inserted[0];
    if (!row) {
      // The same key again: the first request's result, never a second send.
      return this.resultOf(await this.byKey(request.idempotencyKey));
    }
    if (new Date(row.not_before).getTime() <= Date.now()) {
      return this.attempt(row.id);
    }
    return this.resultOf(row);
  }

  /** The one-minute job: mark lost sends uncertain, then attempt every due send. */
  async runDue(now = new Date()): Promise<number> {
    await this.dataSource.query(
      `UPDATE wa_outbound_sends
          SET status = 'uncertain', failure_reason = $1, "updatedAt" = now()
        WHERE status = 'sending' AND lease_until < now()`,
      [ENGINE_FAILURES.uncertain],
    );
    if (!this.enabled()) return 0;
    const due: { id: string }[] = await this.dataSource.query(
      `SELECT id FROM (
         SELECT id, not_before,
                row_number() OVER (PARTITION BY chatbot_id ORDER BY not_before, "createdAt") AS n
           FROM wa_outbound_sends
          WHERE status = 'queued' AND not_before <= $1
            -- WA-C: a paused or cancelled campaign's sends wait (and take no place in the tick).
           AND NOT EXISTS (SELECT 1 FROM wa_campaigns k
                         WHERE k.id = wa_outbound_sends.campaign_id
                           AND k.status IN ('paused', 'cancelled'))
       ) d WHERE n <= $2 ORDER BY not_before LIMIT 500`,
      [now, SENDS_PER_TICK_PER_NUMBER],
    );
    let attempted = 0;
    for (const { id } of due) {
      try {
        await this.attempt(id, now);
        attempted += 1;
      } catch (error) {
        this.logger.warn(
          `[WA-B] send ${id} attempt failed: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
    return attempted;
  }

  /** Claim one queued, due send and carry it through the checks to Meta. */
  async attempt(id: string, now = new Date()): Promise<SendResult> {
    if (!this.enabled()) return this.resultOf(await this.byId(id));
    const claimed: unknown = await this.dataSource.query(
      `UPDATE wa_outbound_sends
          SET status = 'sending', attempts = attempts + 1, lease_until = $2, "updatedAt" = now()
        WHERE id = $1 AND status = 'queued' AND not_before <= $3
         AND NOT EXISTS (SELECT 1 FROM wa_campaigns k
                         WHERE k.id = wa_outbound_sends.campaign_id
                           AND k.status IN ('paused', 'cancelled'))
        RETURNING *`,
      [id, new Date(now.getTime() + SEND_LEASE_MS), now],
    );
    const row = firstRow<SendRow>(claimed);
    if (!row) return this.resultOf(await this.byId(id));

    try {
      return await this.checkAndSend(row, now);
    } catch (error) {
      // Nothing reached Meta on this path (sendTo handles its own failures), so it can wait.
      await this.requeue(
        row.id,
        new Date(now.getTime() + 60_000),
        null,
        'internal',
      );
      throw error;
    }
  }

  private async checkAndSend(row: SendRow, now: Date): Promise<SendResult> {
    const decision = await this.decide(row, now);
    switch (decision.kind) {
      case 'fail':
        return this.fail(row, decision.reason, null);
      case 'skip':
        return this.skip(row, decision.reason);
      case 'defer':
        return this.defer(row, decision.until, decision.why);
      default:
        return this.sendTo(
          row,
          decision.number,
          decision.recipient,
          decision.template,
          decision.windowOpen,
          now,
        );
    }
  }

  /**
   * WA-C: what an attempt would do with this request now, without sending or writing anything.
   * The same checks, in the same order, as a real attempt; a campaign's preview counts these.
   */
  async check(request: SendRequest, now = new Date()): Promise<SendCheck> {
    const row = {
      id: '',
      idempotency_key: request.idempotencyKey,
      chatbot_id: request.chatbotId,
      contact_id: request.contactId,
      purpose: request.purpose,
      entry_id: request.entryId ?? null,
      campaign_id: request.campaignId ?? null,
      template_name: request.template?.name ?? null,
      template_language: request.template?.language ?? null,
      template_id: request.template?.id ?? null,
      text: request.text ?? null,
      variables: request.variables ?? {},
      buttons: request.buttons ?? null,
      button_payloads: request.buttonPayloads ?? null,
      not_before: request.notBefore ?? now,
      status: 'queued',
      skip_reason: null,
      deferred_for: null,
      failure_code: null,
      failure_reason: null,
      attempts: 0,
      provider_message_id: null,
      cost_estimate_micros: null,
      wa_message_id: null,
    } satisfies SendRow;
    const decision = await this.decide(row, now, { skipDailyLimit: true });
    switch (decision.kind) {
      case 'fail':
        return { outcome: 'fail', reason: decision.reason };
      case 'skip':
        return { outcome: 'skip', reason: decision.reason };
      case 'defer':
        return { outcome: 'defer', until: decision.until, why: decision.why };
      default:
        return {
          outcome: 'send',
          address: decision.recipient.address,
          category: decision.template?.category ?? null,
          windowOpen: decision.windowOpen,
        };
    }
  }

  /** Every check before a send, in order. Reads only. */
  private async decide(
    row: SendRow,
    now: Date,
    options: { skipDailyLimit?: boolean } = {},
  ): Promise<Decision> {
    const [bot]: { settings: Record<string, unknown> | null }[] =
      await this.dataSource.query(
        `SELECT settings FROM chatbots WHERE id = $1`,
        [row.chatbot_id],
      );
    const number = await this.numbers.forChatbot(row.chatbot_id);
    if (!bot || !number) {
      return { kind: 'fail', reason: ENGINE_FAILURES.no_number };
    }
    // A message about an entry goes only while the entry stands (not cancelled, done or deleted).
    if (
      row.entry_id &&
      row.purpose !== 'campaign' &&
      !(await this.entryLive(row))
    ) {
      return { kind: 'skip', reason: 'entry_changed' };
    }
    // SS1 S10: a session check-in goes only while its switch is on.
    if (
      row.purpose === 'check_in' &&
      !switchOn(this.config, SWITCHES.sessionCheckIn)
    ) {
      return { kind: 'skip', reason: 'switch_off' };
    }
    // Good Bots phase 5: a follow-up goes only while its bot still has that check-in.
    const followUp = row.purpose === 'bot_check_in';
    if (followUp && !followUpStillSet(bot.settings, row.idempotency_key)) {
      return { kind: 'skip', reason: 'switch_off' };
    }
    const recipient = await this.recipient(row, number);
    if (!recipient) return { kind: 'skip', reason: 'no_whatsapp_address' };
    if (recipient.blocked) return { kind: 'skip', reason: 'blocked' };
    if (recipient.consentStatus === 'opted_out')
      return { kind: 'skip', reason: 'opted_out' };

    const consent = await this.ledger.stateFor(
      row.chatbot_id,
      row.contact_id,
      row.purpose,
      row.entry_id,
    );
    if (consent === 'opted_out') return { kind: 'skip', reason: 'opted_out' };
    // A follow-up's text inside the 24-hour window goes on in the conversation the person had
    // there, so only an opt-out stops it; its template outside the window needs an opt-in (below).
    if (consent !== 'opted_in' && !followUp)
      return { kind: 'skip', reason: 'no_opt_in' };

    if (await this.atRisk(row, now)) return { kind: 'skip', reason: 'at_risk' };
    if (followUp) {
      const held = await this.followUpHeld(row, bot.settings);
      if (held) return { kind: 'skip', reason: held };
    }

    const lastInbound = await this.lastInbound(row);
    const windowOpen = whatsappWindowOpen(lastInbound, now);
    let template: MessageTemplateView | null = null;
    if (!(windowOpen && row.text)) {
      if (!row.template_name)
        return { kind: 'skip', reason: 'window_closed_no_template' };
      if (consent !== 'opted_in') return { kind: 'skip', reason: 'no_opt_in' };
      template = await this.templates.findApproved(number.wabaId, {
        name: row.template_name,
        language: row.template_language ?? 'en',
        ...(row.template_id ? { id: row.template_id } : {}),
      });
      if (!template) return { kind: 'skip', reason: 'template_not_approved' };
    }

    const settings = (bot.settings ?? {}) as {
      outbound?: { quietHours?: { start?: string; end?: string } };
    };
    const chattingNow =
      row.purpose === 'confirmation' &&
      !!lastInbound &&
      now.getTime() - lastInbound.getTime() < CHATTING_NOW_MS;
    if (!chattingNow) {
      const zone = assistantZone(
        bot.settings as Parameters<typeof assistantZone>[0],
      );
      // Good Bots phase 5: a follow-up waits out its own quiet hours, then night mode's.
      const windows = followUp
        ? followUpQuietHours(bot.settings)
        : [settings.outbound?.quietHours];
      for (const hours of windows) {
        const until = quietUntil(now, zone, hours);
        if (until) return { kind: 'defer', until, why: 'quiet_hours' };
      }
    }

    if (this.credits) {
      const state = await this.credits.creditsAvailable({
        chatbotId: row.chatbot_id,
        for: 'customers',
      });
      if (!state.available) return { kind: 'skip', reason: 'no_credits' };
    }

    if (template && !options.skipDailyLimit) {
      const until = await this.dailyLimitUntil(number, now);
      if (until) return { kind: 'defer', until, why: 'daily_limit' };
    }

    return { kind: 'send', number, recipient, template, windowOpen };
  }

  private async sendTo(
    row: SendRow,
    number: OutboundNumber,
    recipient: Recipient,
    template: MessageTemplateView | null,
    windowOpen: boolean,
    now: Date,
  ): Promise<SendResult> {
    // What the Inbox shows: the text, or the template filled in.
    let body = row.text ?? '';
    let send: () => Promise<{ providerMessageId: string }>;
    if (template) {
      const problems = templateProblems(template.content);
      if (problems.length)
        return this.fail(row, ENGINE_FAILURES.template_invalid, null);
      const count = variableCount(template.content.body);
      const params: string[] = [];
      for (let n = 1; n <= count; n++) {
        const value = templateParam(row.variables?.[String(n)]);
        if (value === null)
          return this.fail(row, ENGINE_FAILURES.variable_missing, null);
        params.push(value);
      }
      body = renderTemplate(template, params);
      const components = sendComponents(params, row.button_payloads ?? []);
      if (!this.provider.sendTemplate)
        return this.fail(row, ENGINE_FAILURES.no_number, null);
      send = () =>
        this.provider.sendTemplate!(
          recipient.address,
          { name: template.name, language: template.language, components },
          number.creds,
        );
    } else if (
      row.buttons?.length &&
      this.provider.sendInteractive &&
      whatsappInteractiveFits(interactiveOf(row))
    ) {
      send = () =>
        this.provider.sendInteractive!(
          recipient.address,
          interactiveOf(row),
          number.creds,
        );
    } else {
      send = () =>
        this.provider.sendText(recipient.address, row.text!, number.creds);
    }

    // One message in the Inbox per send, kept across retries.
    const waMessageId =
      row.wa_message_id ?? (await this.recordMessage(row, recipient, body));
    if (!row.wa_message_id) {
      await this.dataSource.query(
        `UPDATE wa_outbound_sends SET wa_message_id = $2 WHERE id = $1`,
        [row.id, waMessageId],
      );
    }
    const category = template?.category ?? null;
    try {
      const { providerMessageId } = await send();
      const cost = await this.costOf(
        recipient.address,
        category,
        windowOpen,
        now,
      );
      await this.dataSource.query(
        `UPDATE wa_outbound_sends
            SET status = 'sent', provider_message_id = $2, sent_at = $3, lease_until = NULL,
                used_template = $4, category = $5, cost_estimate_micros = $6,
                business_number_id = $7, wa_message_id = $8, skip_reason = NULL,
                failure_code = NULL, failure_reason = NULL, "updatedAt" = now()
          WHERE id = $1`,
        [
          row.id,
          providerMessageId,
          now,
          !!template,
          category,
          cost,
          number.businessNumberId,
          waMessageId,
        ],
      );
      await this.markMessage(waMessageId, 'sent', providerMessageId, null);
      return {
        status: 'sent',
        providerMessageId,
        costEstimateMicros: cost,
        sendId: row.id,
      };
    } catch (error) {
      const code = (error as { code?: unknown })?.code;
      const errorCode = typeof code === 'number' ? code : null;
      const reason = failedSendReason(errorCode);
      const kind = classifyFailure(error);
      if (kind === 'uncertain') {
        // It may have reached the person: never sent again; the owner sees it as unknown.
        await this.dataSource.query(
          `UPDATE wa_outbound_sends
              SET status = 'uncertain', failure_reason = $2, lease_until = NULL, "updatedAt" = now()
            WHERE id = $1`,
          [row.id, ENGINE_FAILURES.uncertain],
        );
        return {
          status: 'failed',
          reason: ENGINE_FAILURES.uncertain,
          sendId: row.id,
        };
      }
      const next = kind === 'retry' ? retryAt(row.attempts, now) : null;
      if (next) {
        await this.requeue(row.id, next, errorCode, reason);
        return { status: 'queued', notBefore: next, sendId: row.id };
      }
      await this.markMessage(waMessageId, 'failed', null, reason);
      return this.fail(row, reason, errorCode);
    }
  }

  // ─────────────────────────────────────────────────────────── checks

  private async recipient(
    row: SendRow,
    number: OutboundNumber,
  ): Promise<Recipient | null> {
    const [found]: {
      id: string;
      phone_e164: string | null;
      bsuid: string | null;
      consent_status: string;
      blocked_at: Date | null;
    }[] = await this.dataSource.query(
      `SELECT w.id, w.phone_e164, w.bsuid, w.consent_status, w.blocked_at
         FROM chatbot_contact_identities i
         JOIN wa_contacts w
           ON (w.phone_e164 = i.external_id OR w.bsuid = i.external_id)
          AND w.business_number_id IS NOT DISTINCT FROM $3
        WHERE i.contact_id = $1 AND i.chatbot_id = $2 AND i.channel = 'whatsapp'
        LIMIT 1`,
      [row.contact_id, row.chatbot_id, number.businessNumberId],
    );
    if (!found) return null;
    const address = waAddressOf({
      phoneE164: found.phone_e164,
      bsuid: found.bsuid,
    });
    if (!address) return null;
    return {
      waContactId: found.id,
      address,
      consentStatus: found.consent_status,
      blocked: !!found.blocked_at,
    };
  }

  private async entryLive(row: SendRow): Promise<boolean> {
    const rows = await this.dataSource.query(
      `SELECT 1 FROM collection_records
        WHERE id = $1 AND chatbot_id = $2 AND deleted_at IS NULL
          AND COALESCE(data->>'status', '') <> ALL($3::text[])`,
      [row.entry_id, row.chatbot_id, CLOSED_STATUSES],
    );
    return rows.length > 0;
  }

  /** Crisis wins: anyone flagged at risk with this assistant in the last 24 hours gets nothing. */
  private async atRisk(row: SendRow, now: Date): Promise<boolean> {
    const rows = await this.dataSource.query(
      `SELECT 1 FROM chatbot_conversations
        WHERE chatbot_id = $1 AND contact_id = $2
          AND safety_at > $3
        LIMIT 1`,
      [row.chatbot_id, row.contact_id, new Date(now.getTime() - 24 * 3600_000)],
    );
    return rows.length > 0;
  }

  /**
   * Good Bots phase 5: why a follow-up must not go, beyond the engine's own checks, or null.
   * - `crisis_hold`: the person was ever flagged at risk with this bot, and its owner doesn't let
   *   a flagged chat resume (`crisisResumeRule` never, the default). With `after_idle` the
   *   24-hour at-risk rule above is the hold.
   * - `with_a_person`: someone on the team has the chat, or it is waiting for one.
   * - `wrote_since`: the person wrote after the check-in was scheduled.
   */
  private async followUpHeld(
    row: SendRow,
    settings: Record<string, unknown> | null,
  ): Promise<SkipReason | null> {
    const [state]: {
      flagged: boolean | null;
      with_person: boolean | null;
      wrote_since: boolean | null;
    }[] = await this.dataSource.query(
      `SELECT bool_or(c.safety_first_at IS NOT NULL) AS flagged,
              bool_or(c.handled_by_user_id IS NOT NULL OR c.needs_person_since IS NOT NULL)
                AS with_person,
              EXISTS (SELECT 1 FROM chatbot_messages m
                        JOIN chatbot_conversations k ON k.id = m.conversation_id
                       WHERE k.chatbot_id = $1 AND k.contact_id = $2 AND m.direction = 'inbound'
                         AND m."createdAt" > (SELECT s."createdAt" FROM wa_outbound_sends s
                                               WHERE s.id = $3)) AS wrote_since
         FROM chatbot_conversations c
        WHERE c.chatbot_id = $1 AND c.contact_id = $2`,
      [row.chatbot_id, row.contact_id, row.id || null],
    );
    if (
      state?.flagged &&
      safetySettingsOf(settings as never).crisisResumeRule !== 'after_idle'
    ) {
      return 'crisis_hold';
    }
    if (state?.with_person) return 'with_a_person';
    if (state?.wrote_since) return 'wrote_since';
    return null;
  }

  private async lastInbound(row: SendRow): Promise<Date | null> {
    const [found]: { at: Date | null }[] = await this.dataSource.query(
      `SELECT max(m."createdAt") AS at
         FROM chatbot_messages m
         JOIN chatbot_conversations c ON c.id = m.conversation_id
        WHERE c.chatbot_id = $1 AND c.contact_id = $2
          AND m.channel = 'whatsapp' AND m.direction = 'inbound'`,
      [row.chatbot_id, row.contact_id],
    );
    return found?.at ? new Date(found.at) : null;
  }

  /**
   * When the number may send another template, or null if it may now. Meta counts
   * business-initiated conversations over a rolling 24 hours.
   */
  private async dailyLimitUntil(
    number: OutboundNumber,
    now: Date,
  ): Promise<Date | null> {
    const configured = Number(number.settings?.dailyLimit);
    const limit =
      Number.isFinite(configured) && configured > 0
        ? configured
        : DEFAULT_DAILY_LIMIT;
    const since = new Date(now.getTime() - 24 * 3600_000);
    const rows: { sent_at: Date }[] = await this.dataSource.query(
      `SELECT sent_at FROM wa_outbound_sends
        WHERE status = 'sent' AND used_template
          AND business_number_id IS NOT DISTINCT FROM $1 AND sent_at > $2
        ORDER BY sent_at ASC`,
      [number.businessNumberId, since],
    );
    if (rows.length < limit) return null;
    // The day's count drops when the oldest counted send passes 24 hours.
    const oldest = new Date(rows[rows.length - limit].sent_at);
    return new Date(oldest.getTime() + 24 * 3600_000 + 1000);
  }

  private async costOf(
    address: string,
    category: string | null,
    windowOpen: boolean,
    now: Date,
  ): Promise<number> {
    // Free-form messages inside the window are free; so are utility templates inside it.
    if (!category || (windowOpen && category === 'UTILITY')) return 0;
    const country = countryOf(address);
    if (!country || !this.catalogue) return 0;
    try {
      const rate = await this.catalogue.whatsAppRateAt(
        country,
        category.toLowerCase(),
        now,
      );
      return rate?.priceMicros ?? 0;
    } catch {
      return 0;
    }
  }

  // ─────────────────────────────────────────────────────────── recording

  /** The message in the contact's thread, so the Inbox shows it with ticks and its fee is charged. */
  private async recordMessage(
    row: SendRow,
    recipient: Recipient,
    body: string,
  ): Promise<string> {
    let [thread]: { id: string }[] = await this.dataSource.query(
      `SELECT id FROM wa_conversations
        WHERE contact_id = $1 AND chatbot_id = $2
        ORDER BY last_message_at DESC LIMIT 1`,
      [recipient.waContactId, row.chatbot_id],
    );
    if (!thread) {
      [thread] = await this.dataSource.query(
        `INSERT INTO wa_conversations (contact_id, chatbot_id, connector_id)
         VALUES ($1, $2, (SELECT c.id FROM connectors c
                           WHERE c.chatbot_id = $2 AND c.type = 'whatsapp' AND c."deletedAt" IS NULL
                           ORDER BY c."createdAt" LIMIT 1))
         RETURNING id`,
        [recipient.waContactId, row.chatbot_id],
      );
    }
    const [message]: { id: string }[] = await this.dataSource.query(
      `INSERT INTO wa_messages (conversation_id, contact_id, direction, body, handled_by, status)
       VALUES ($1, $2, 'outbound', $3, 'outbound', 'queued')
       RETURNING id`,
      [thread.id, recipient.waContactId, body || ' '],
    );
    await this.dataSource.query(
      `UPDATE wa_conversations SET last_message_at = now(), message_count = message_count + 1
        WHERE id = $1`,
      [thread.id],
    );
    return message.id;
  }

  private async markMessage(
    id: string,
    status: 'sent' | 'failed',
    providerMessageId: string | null,
    error: string | null,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE wa_messages
          SET status = $2, provider_message_id = COALESCE($3, provider_message_id),
              error_message = $4, "updatedAt" = now()
        WHERE id = $1`,
      [id, status, providerMessageId, error],
    );
    try {
      await this.sharedStore?.sync([id]);
    } catch {
      // The copy is best effort; the send is recorded either way.
    }
  }

  private async skip(row: SendRow, reason: SkipReason): Promise<SendResult> {
    await this.dataSource.query(
      `UPDATE wa_outbound_sends
          SET status = 'skipped', skip_reason = $2, lease_until = NULL, "updatedAt" = now()
        WHERE id = $1`,
      [row.id, reason],
    );
    return { status: 'skipped', reason, sendId: row.id };
  }

  private async defer(
    row: SendRow,
    until: Date,
    why: 'quiet_hours' | 'daily_limit',
  ): Promise<SendResult> {
    await this.dataSource.query(
      `UPDATE wa_outbound_sends
          SET status = 'queued', not_before = $2, deferred_for = $3, lease_until = NULL,
              attempts = GREATEST(attempts - 1, 0), "updatedAt" = now()
        WHERE id = $1`,
      [row.id, until, why],
    );
    return {
      status: 'queued',
      notBefore: until,
      deferredFor: why,
      sendId: row.id,
    };
  }

  private async requeue(
    id: string,
    at: Date,
    code: number | null,
    reason: string | null,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE wa_outbound_sends
          SET status = 'queued', not_before = $2, failure_code = $3, failure_reason = $4,
              lease_until = NULL, "updatedAt" = now()
        WHERE id = $1`,
      [id, at, code, reason],
    );
  }

  private async fail(
    row: SendRow,
    reason: string,
    code: number | null,
  ): Promise<SendResult> {
    await this.dataSource.query(
      `UPDATE wa_outbound_sends
          SET status = 'failed', failure_reason = $2, failure_code = $3, lease_until = NULL,
              "updatedAt" = now()
        WHERE id = $1`,
      [row.id, reason.slice(0, 500), code],
    );
    return {
      status: 'failed',
      reason,
      ...(code !== null ? { errorCode: code } : {}),
      sendId: row.id,
    };
  }

  private async byKey(key: string): Promise<SendRow> {
    const [row]: SendRow[] = await this.dataSource.query(
      `SELECT * FROM wa_outbound_sends WHERE idempotency_key = $1`,
      [key.slice(0, 200)],
    );
    return row;
  }

  private async byId(id: string): Promise<SendRow> {
    const [row]: SendRow[] = await this.dataSource.query(
      `SELECT * FROM wa_outbound_sends WHERE id = $1`,
      [id],
    );
    return row;
  }

  /** A row's result as the caller sees it. */
  resultOf(row: SendRow): SendResult {
    switch (row.status) {
      case 'sent':
        return {
          status: 'sent',
          providerMessageId: row.provider_message_id ?? '',
          costEstimateMicros: row.cost_estimate_micros ?? 0,
          sendId: row.id,
        };
      case 'skipped':
        return {
          status: 'skipped',
          reason: row.skip_reason ?? 'duplicate',
          sendId: row.id,
        };
      case 'failed':
      case 'uncertain':
        return {
          status: 'failed',
          reason: row.failure_reason ?? ENGINE_FAILURES.uncertain,
          ...(row.failure_code !== null ? { errorCode: row.failure_code } : {}),
          sendId: row.id,
        };
      default:
        return {
          status: 'queued',
          notBefore: new Date(row.not_before),
          ...(row.deferred_for ? { deferredFor: row.deferred_for } : {}),
          sendId: row.id,
        };
    }
  }

  private enabled(): boolean {
    return switchOn(this.config, SWITCHES.outbound);
  }
}

const interactiveOf = (row: SendRow): WhatsAppInteractive => ({
  type: 'button',
  body: row.text ?? '',
  buttons: (row.buttons ?? []).slice(0, 3),
});

/** The template as the person reads it, with the values filled in. */
export function renderTemplate(
  template: MessageTemplateView,
  params: string[],
): string {
  const fill = (text: string) =>
    text.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => params[Number(n) - 1] ?? '');
  return [
    template.content.header,
    fill(template.content.body),
    template.content.footer,
  ]
    .filter((part) => part && part.trim())
    .join('\n\n');
}

/** The first row of a query result: TypeORM gives an UPDATE … RETURNING as [rows, count]. */
function firstRow<T>(result: unknown): T | undefined {
  if (!Array.isArray(result)) return undefined;
  if (Array.isArray(result[0])) return (result[0] as T[])[0];
  return result[0] as T | undefined;
}
