import { Injectable } from '@nestjs/common';
import { Request } from 'express';
import {
  InboundWhatsAppMessage,
  WaNumberCredentials,
  WhatsAppConnectionCheck,
  WhatsAppInteractive,
  WhatsAppMedia,
  WhatsAppProvider,
  WhatsAppTemplateSend,
  isGupshupProvider,
} from '../type/whatsapp-provider.interface';
import { GupshupWhatsAppProvider } from './gupshup-whatsapp.provider';
import { MetaWhatsAppProvider } from './meta-whatsapp.provider';

/**
 * WA-G: one provider per connected number.
 *
 * Bound to `WHATSAPP_PROVIDER`, so the eleven places that inject the provider are unchanged. Every
 * call that touches a number already takes that number's credentials, and the credentials say
 * which provider the number is on (`creds.provider`). Absent or `'meta'` means Meta, and the call
 * is passed to `MetaWhatsAppProvider` with exactly the arguments it was given: the env platform
 * number and every Meta number behave as before WA-G (`whatsapp-provider.router.spec.ts`).
 *
 * The three calls without credentials (the handshake, the signature check and parsing) are the
 * Meta webhook's; Gupshup's webhook has its own route and calls the Gupshup provider directly.
 */
@Injectable()
export class WhatsAppProviderRouter implements WhatsAppProvider {
  readonly name = 'meta';

  constructor(
    private readonly meta: MetaWhatsAppProvider,
    private readonly gupshup: GupshupWhatsAppProvider,
  ) {}

  /** The provider a number's calls go to. */
  for(creds?: WaNumberCredentials): WhatsAppProvider {
    // WA-G2: an organisation's own Gupshup account goes to the same provider as Ally's.
    return isGupshupProvider(creds?.provider) ? this.gupshup : this.meta;
  }

  verifyWebhookChallenge(
    query: Record<string, unknown>,
    expectedToken?: string,
  ): string | null {
    return this.meta.verifyWebhookChallenge(query, expectedToken);
  }

  verifyRequest(req: Request, appSecret?: string): boolean {
    return this.meta.verifyRequest(req, appSecret);
  }

  parseInbound(body: unknown): InboundWhatsAppMessage[] {
    return this.meta.parseInbound(body);
  }

  async sendText(
    ...args: [string, string, WaNumberCredentials?]
  ): Promise<{ providerMessageId: string }> {
    return this.for(args[2]).sendText(...args);
  }

  async sendInteractive(
    ...args: [string, WhatsAppInteractive, WaNumberCredentials?]
  ): Promise<{ providerMessageId: string }> {
    return this.require(args[2], 'sendInteractive')(...args);
  }

  async sendMedia(
    ...args: [string, WhatsAppMedia, WaNumberCredentials?]
  ): Promise<{ providerMessageId: string }> {
    return this.require(args[2], 'sendMedia')(...args);
  }

  async downloadMedia(
    ...args: [string, WaNumberCredentials?, number?, string?]
  ): Promise<{ data: Buffer; mimeType: string; sizeBytes: number }> {
    return this.require(args[1], 'downloadMedia')(...args);
  }

  async uploadMedia(
    ...args: [
      { data: Buffer; mimeType: string; filename?: string },
      WaNumberCredentials?,
    ]
  ): Promise<{ mediaId: string }> {
    return this.require(args[1], 'uploadMedia')(...args);
  }

  /** Best effort, as the interface says: a provider without it (Gupshup, for now) shows none. */
  async showTypingIndicator(
    ...args: [string, WaNumberCredentials?]
  ): Promise<void> {
    const provider = this.for(args[1]);
    if (provider.showTypingIndicator) {
      await provider.showTypingIndicator(...args);
    }
  }

  async checkConnection(
    ...args: [WaNumberCredentials?]
  ): Promise<WhatsAppConnectionCheck> {
    return this.require(args[0], 'checkConnection')(...args);
  }

  async registerPhoneNumber(
    ...args: [string, WaNumberCredentials?]
  ): Promise<void> {
    return this.require(args[1], 'registerPhoneNumber')(...args);
  }

  async subscribeApp(...args: [WaNumberCredentials?]): Promise<void> {
    return this.require(args[0], 'subscribeApp')(...args);
  }

  async sendTemplate(
    ...args: [string, WhatsAppTemplateSend, WaNumberCredentials?]
  ): Promise<{ providerMessageId: string }> {
    return this.require(args[2], 'sendTemplate')(...args);
  }

  async listTemplates(...args: [WaNumberCredentials?]): Promise<unknown[]> {
    return this.require(args[0], 'listTemplates')(...args);
  }

  async createTemplate(
    ...args: [Record<string, unknown>, WaNumberCredentials?]
  ): Promise<{ id: string; status?: string; providerTemplateId?: string }> {
    return this.require(args[1], 'createTemplate')(...args);
  }

  async editTemplate(
    ...args: [string, Record<string, unknown>, WaNumberCredentials?]
  ): Promise<void> {
    return this.require(args[2], 'editTemplate')(...args);
  }

  /**
   * The number's provider's method, bound. A provider without it throws a plain error, which the
   * send engine reads as uncertain (never re-sent) and every other caller already reports.
   */
  private require<K extends keyof WhatsAppProvider>(
    creds: WaNumberCredentials | undefined,
    method: K,
  ): NonNullable<WhatsAppProvider[K]> {
    const provider = this.for(creds);
    const fn = provider[method];
    if (typeof fn !== 'function') {
      throw new Error(
        `WhatsApp through ${provider.name} can't do this (${String(method)}).`,
      );
    }
    return (fn as (...a: unknown[]) => unknown).bind(provider) as NonNullable<
      WhatsAppProvider[K]
    >;
  }
}
