import { WaStatusService } from '../service/wa-status.service';
import {
  GUPSHUP_SECRET_HEADER,
  GupshupWhatsAppProvider,
} from '../provider/gupshup-whatsapp.provider';
import { SetupRow, WaSetupService } from '../setup/wa-setup.service';
import {
  gupshupAppIdOf,
  normaliseGupshupBody,
  parseGupshupSetupEvents,
} from '../util/gupshup-webhook';
import { MessageTemplatesService } from '../outbound/templates/message-templates.service';
import { CampaignsService } from '../campaigns/campaigns.service';
import { WhatsAppPricingService } from 'src/billing/service/whatsapp-pricing.service';
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
  Optional,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { LoggerService } from 'src/logger/logger.service';
import { WhatsAppInboundProducer } from '../producer/whatsapp-inbound.producer';
import { WhatsAppBusinessNumberService } from '../service/whatsapp-business-number.service';
import {
  InboundWhatsAppMessage,
  WHATSAPP_PROVIDER,
  WhatsAppProvider,
  isGupshupProvider,
} from '../type/whatsapp-provider.interface';

/** WA-G: the Gupshup number, or open setup, a webhook URL belongs to. */
interface GupshupTarget {
  number: { phoneNumberId: string } | null;
  numberId: string | null;
  setup: SetupRow | null;
  secret: string | undefined;
  appId: string | null;
  /** WA-G2: on the organisation's own Gupshup account. */
  own: boolean;
  /** WA-G2: Gupshup has sent our header before, so it must come every time. */
  headerRequired: boolean;
  label: string;
}

/**
 * The provider's webhook. Public by necessity, authenticated by signature.
 *
 * There is NO guard decorator, and that is deliberate rather than an omission: Meta cannot present a
 * JWT or an API key, so the `X-Hub-Signature-256` HMAC over the raw body IS the authentication. The
 * shape follows livekit-webhook.controller.ts, with one deliberate divergence — that controller reads
 * the raw body by iterating `req`, which cannot work because `express.json` in main.ts has already
 * consumed the stream. This one uses `req.rawBody`, captured by the `verify` hook added there.
 *
 * TWO KINDS OF URL. The bare path is Ally's own Meta app: the env-configured platform number and
 * numbers connected through Embedded Signup, signed with WHATSAPP_APP_SECRET and routed by the
 * `phone_number_id` in each message. `/:webhookKey` belongs to one organisation's number connected
 * from THEIR Meta app — signed with their app secret, which is why the URL, not the body, has to
 * say whose it is: nothing in the body may be trusted before the signature is checked.
 *
 * Excluded from Swagger: it is not a consumer of ours, and publishing the shape of an
 * unauthenticated endpoint invites probing.
 */
@ApiExcludeController()
@Controller('v1/webhook/whatsapp')
export class WhatsAppWebhookController {
  private readonly logger = LoggerService.getInstance(
    WhatsAppWebhookController.name,
  );

  constructor(
    @Inject(WHATSAPP_PROVIDER)
    private readonly provider: WhatsAppProvider,
    private readonly inboundProducer: WhatsAppInboundProducer,
    private readonly numberService: WhatsAppBusinessNumberService,
    @Optional() private readonly pricing?: WhatsAppPricingService,
    // WA-A §3: sent, delivered, read and failed, stored per outgoing message.
    @Optional() private readonly statuses?: WaStatusService,
    // WA-B §1: a template approved, rejected (with Meta's reason) or paused.
    @Optional() private readonly templates?: MessageTemplatesService,
    // WA-C: a quality flag or account warning pauses that account's running campaigns.
    @Optional() private readonly campaigns?: CampaignsService,
    // WA-G: Gupshup numbers' webhooks, and the guided setup they report to.
    @Optional() private readonly gupshup?: GupshupWhatsAppProvider,
    @Optional() private readonly setups?: WaSetupService,
  ) {}

  /**
   * Webhook registration handshake.
   *
   * Meta GETs this once when the webhook URL is saved and expects `hub.challenge` echoed back as
   * plain text. Returns 403 rather than an empty 200 on a bad token, so a misconfigured verify token
   * shows up as a failed registration in Meta's console instead of a webhook that silently never
   * delivers.
   */
  @Get()
  handshake(
    @Query() query: Record<string, unknown>,
    @Res() res: Response,
  ): void {
    const challenge = this.provider.verifyWebhookChallenge(query);
    if (challenge === null) {
      res.status(HttpStatus.FORBIDDEN).send();
      return;
    }
    res.status(HttpStatus.OK).type('text/plain').send(challenge);
  }

  /**
   * Inbound message delivery.
   *
   * Does the minimum and returns: verify, parse, enqueue, 200. Everything real happens in the
   * consumer, because Meta retries a webhook it considers failed and its patience is measured in
   * seconds — doing retrieval here would guarantee duplicate deliveries under load.
   *
   * Status codes are chosen carefully:
   *  - 403 on a bad signature. A signature failure is either an attack or a misconfigured
   *    WHATSAPP_APP_SECRET, and both must be loud. A webhook that 200s while answering nobody is the
   *    worst possible failure, because everything looks healthy.
   *  - 200 on every parse or business failure, including an unparsable payload. Those will fail
   *    identically on redelivery, so a retry storm buys nothing.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  async receive(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (!this.provider.verifyRequest(req)) {
      res.status(HttpStatus.FORBIDDEN).send();
      return;
    }

    // Respond first, then enqueue. The provider is waiting on this socket, and an enqueue that takes
    // a moment must not push the response past its timeout and trigger a redelivery.
    res.status(HttpStatus.OK).send();
    // CR1: Meta's fee for each billable message an assistant sent. After the response, never awaited.
    void this.pricing?.recordStatuses(req.body);
    void this.statuses?.record(req.body);
    void this.templates?.recordStatusUpdates(req.body).catch(() => undefined);
    void this.campaigns?.recordQuality(req.body).catch(() => undefined);

    try {
      const messages = this.provider.parseInbound(req.body);
      // Normal and frequent: delivery receipts, read receipts and status updates arrive empty.
      for (const message of messages) {
        // One Meta app can hold several numbers. A message to one that no organisation has
        // connected (the free test number beside the real one, or a disconnected number) is
        // skipped: a reply would reach the worker from a number they never wrote to.
        const number = await this.numberService.resolveForSharedWebhook(
          message.phoneNumberId,
        );
        if (!number) {
          this.logger.warn(
            `Ignoring a message sent to phone number id ${message.phoneNumberId}, ` +
              'which no connected number answers for',
          );
          continue;
        }
        await this.inboundProducer.enqueue(message);
      }
    } catch (error) {
      // Cannot change the response now, so the failure is recorded loudly instead. Losing an inbound
      // message here is a real (if rare) gap; it is preferable to holding the socket open.
      this.logger.error(
        `Failed to enqueue an inbound WhatsApp message: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /** Handshake for one organisation's own number, against that number's verify token. */
  @Get(':webhookKey')
  async numberHandshake(
    @Param('webhookKey') webhookKey: string,
    @Query() query: Record<string, unknown>,
    @Res() res: Response,
  ): Promise<void> {
    const number = await this.numberService.findByWebhookKey(webhookKey);
    const challenge = number
      ? this.provider.verifyWebhookChallenge(query, number.verifyToken)
      : null;
    if (!number || challenge === null) {
      res.status(HttpStatus.FORBIDDEN).send();
      return;
    }
    await this.numberService.markWebhookVerified(number);
    res.status(HttpStatus.OK).type('text/plain').send(challenge);
  }

  /**
   * Delivery for one organisation's own number. Same contract as the shared path — 403 on a bad
   * signature, 200 on everything after it — with the signature checked against that number's own
   * app secret, and only messages addressed to that number accepted.
   */
  @Post(':webhookKey')
  @HttpCode(HttpStatus.OK)
  async receiveForNumber(
    @Param('webhookKey') webhookKey: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const number = await this.numberService.findByWebhookKey(webhookKey);
    const appSecret = number
      ? await this.numberService.appSecretFor(number).catch(() => undefined)
      : undefined;
    // No app secret means nothing can be verified, so fail closed exactly like a bad signature.
    if (!number || !appSecret || !this.provider.verifyRequest(req, appSecret)) {
      res.status(HttpStatus.FORBIDDEN).send();
      return;
    }

    res.status(HttpStatus.OK).send();
    // CR1: Meta's fee for each billable message an assistant sent. After the response, never awaited.
    void this.pricing?.recordStatuses(req.body);
    void this.statuses?.record(req.body);
    void this.templates?.recordStatusUpdates(req.body).catch(() => undefined);
    void this.campaigns?.recordQuality(req.body).catch(() => undefined);

    try {
      const messages: InboundWhatsAppMessage[] = this.provider
        .parseInbound(req.body)
        .filter((message) => {
          if (message.phoneNumberId === number.phoneNumberId) return true;
          // The organisation's app also holds other numbers (Meta's test number, say). Their
          // messages were signed by the right app, but this URL answers for one number only.
          this.logger.warn(
            `Ignoring a message to phone number id ${message.phoneNumberId} on the webhook ` +
              `of WhatsApp number ${number.id}`,
          );
          return false;
        });
      for (const message of messages) {
        await this.inboundProducer.enqueue(message);
      }
    } catch (error) {
      this.logger.error(
        `Failed to enqueue an inbound WhatsApp message for number ${number.id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /**
   * WA-G: delivery for a number connected through Gupshup (or a Gupshup setup still waiting for
   * its number). Gupshup signs nothing, so three checks come before anything in the body is used:
   * the URL's key names the number, the secret header we set on its subscription must match (403
   * otherwise, like a bad Meta signature), and the body's `gs_app_id` must be that number's app.
   *
   * Then the body is made to look like Meta's (`normaliseGupshupBody`: Gupshup's message id where
   * the existing code looks for a status's id) and goes through exactly what the Meta routes do:
   * the four recorders after the response, and the same queue for messages. Gupshup's own checks
   * (`platform-event`, `set-callback`) are acknowledged and dropped.
   *
   * WA-G2: a number on the organisation's OWN Gupshup account (`gupshup_own`) uses this route
   * too. Its subscription may carry no header (Gupshup's self-serve API doesn't document one, or
   * the owner pasted the URL into Gupshup), so the URL's unguessable key is its secret; a header
   * that is present must be right, and once Gupshup has sent it, it is required. The body's app
   * must be present and the number's. No WhatsApp fee is recorded: the organisation's own Gupshup
   * wallet pays.
   */
  @Post('gupshup/:webhookKey')
  @HttpCode(HttpStatus.OK)
  async receiveGupshup(
    @Param('webhookKey') webhookKey: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const target = await this.gupshupTarget(webhookKey).catch(() => null);
    if (!this.gupshup || !target || !this.gupshupAuthentic(req, target)) {
      res.status(HttpStatus.FORBIDDEN).send();
      return;
    }
    const bodyApp = gupshupAppIdOf(req.body);
    if (target.own && !bodyApp) {
      // An own account's callbacks are only trusted with the app named (WA-G2).
      res.status(HttpStatus.OK).send();
      this.logger.warn(
        `Ignoring a Gupshup callback with no app on the webhook of ${target.label}`,
      );
      return;
    }
    if (bodyApp && target.appId && bodyApp !== target.appId) {
      // Authenticated, but about another app: answered (a retry would say the same) and ignored.
      res.status(HttpStatus.OK).send();
      this.logger.warn(
        `Ignoring a Gupshup callback for another app on the webhook of ${target.label}`,
      );
      return;
    }

    res.status(HttpStatus.OK).send();
    const body = normaliseGupshupBody(req.body);
    if (target.appId) {
      void this.setups
        ?.recordGupshupEvents(target.appId, req.body)
        .catch(() => undefined);
    }
    if (target.number) {
      // WA-G2: an own account's messages are paid from its own Gupshup wallet, not by Ally.
      if (!target.own) void this.pricing?.recordStatuses(body);
      void this.statuses?.record(body);
      void this.templates?.recordStatusUpdates(body).catch(() => undefined);
      void this.campaigns?.recordQuality(body).catch(() => undefined);
    }

    try {
      const messages = this.gupshup.parseInbound(body);
      if (!messages.length) return;
      let phoneNumberId = target.number?.phoneNumberId ?? null;
      if (!target.number && target.setup) {
        // A setup's first message names Meta's phone number id: the number is connected now,
        // and this message answered like any other.
        const seen = parseGupshupSetupEvents(req.body).find(
          (e) => e.kind === 'number',
        );
        if (!seen || seen.kind !== 'number' || !this.setups) return;
        await this.setups.connectFromMessage(target.setup, seen);
        phoneNumberId = seen.phoneNumberId;
      }
      for (const message of messages) {
        if (message.phoneNumberId !== phoneNumberId) {
          this.logger.warn(
            `Ignoring a message to phone number id ${message.phoneNumberId} on the webhook of ${target.label}`,
          );
          continue;
        }
        await this.inboundProducer.enqueue(message);
      }
    } catch (error) {
      this.logger.error(
        `Failed to enqueue an inbound Gupshup message for ${target.label}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /**
   * Whether a Gupshup callback is authentic. Ally's partner route: our secret header, always.
   * WA-G2, an own account: a header that is present must be right (and, the first time, is
   * remembered, so from then on it is required); with none, the URL's key stands as the secret.
   */
  private gupshupAuthentic(req: Request, target: GupshupTarget): boolean {
    if (!this.gupshup) return false;
    if (!target.own || target.headerRequired) {
      return this.gupshup.verifyRequest(req, target.secret);
    }
    if (req.headers[GUPSHUP_SECRET_HEADER] === undefined) return true;
    if (!this.gupshup.verifyRequest(req, target.secret)) return false;
    if (target.numberId) {
      void this.numberService
        .markWebhookHeaderSeen(target.numberId)
        .catch(() => undefined);
    }
    return true;
  }

  /** The Gupshup number (or open setup) a webhook key belongs to, with its secret. */
  private async gupshupTarget(
    webhookKey: string,
  ): Promise<GupshupTarget | null> {
    const number = await this.numberService.findByWebhookKey(webhookKey);
    if (number) {
      if (!isGupshupProvider(number.provider)) return null;
      return {
        number: { phoneNumberId: number.phoneNumberId },
        numberId: number.id,
        setup: null,
        secret: await this.numberService.webhookSecretFor(number),
        appId: number.gupshupAppId ?? null,
        own: number.provider === 'gupshup_own',
        headerRequired: Boolean(number.webhookHeaderSeenAt),
        label: `WhatsApp number ${number.id}`,
      };
    }
    const setup = await this.setups?.findByWebhookKey(webhookKey);
    if (!setup) return null;
    return {
      number: null,
      numberId: null,
      setup,
      secret: await this.setups!.secretFor(setup),
      appId: setup.gupshup_app_id,
      own: setup.route === 'gupshup_own',
      headerRequired: false,
      label: `WhatsApp setup ${setup.id}`,
    };
  }
}
