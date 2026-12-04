import { timingSafeEqual } from 'crypto';
import { Injectable } from '@nestjs/common';
import axios, { AxiosRequestConfig } from 'axios';
import { Request } from 'express';
import { AppConfigService } from 'src/config/config.service';
import {
  InboundWhatsAppMessage,
  WaNumberCredentials,
  WhatsAppConnectionCheck,
  WhatsAppInteractive,
  WhatsAppMedia,
  WhatsAppProvider,
  WhatsAppTemplateSend,
  whatsappInteractiveFits,
  whatsappMediaProblem,
} from '../type/whatsapp-provider.interface';
import { GupshupError } from './gupshup-error';
import {
  GupshupTemplate,
  GupshupListedTemplate,
  fromGupshupTemplate,
  toGupshupTemplateForm,
} from './gupshup-template';
import {
  interactiveContent,
  mediaContent,
  metaMessageBody,
  templateContent,
  textContent,
} from './meta-payloads';
import {
  MAX_MEDIA_DOWNLOAD_BYTES,
  MetaWhatsAppProvider,
} from './meta-whatsapp.provider';
import { MetaTemplateComponent } from '../outbound/templates/meta-template';

/** WA-G: the header Gupshup sends on every callback, set by us when we subscribe (§3). */
export const GUPSHUP_SECRET_HEADER = 'x-ally-webhook-secret';

/** Pages of 100 templates, as many as Meta's list allows (20). */
const TEMPLATE_PAGES = 20;
const TEMPLATE_PAGE_SIZE = 100;

/** Gupshup's file manager: the only host an incoming file's `url` may point at. */
function isGupshupFileUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'gupshup.io' ||
        parsed.hostname.endsWith('.gupshup.io'))
    );
  } catch {
    return false;
  }
}

/** WA-G2: a self-serve call Ally can't make for an organisation's own account. */
const OWN_ACCOUNT_TEMPLATES =
  "Templates for this number are made and changed in the organisation's own Gupshup account.";

/**
 * Where one number's calls go. WA-G's partner API (Ally's partner account, the app's token in
 * `Authorization`), or WA-G2's self-serve API (the organisation's own account: its API key in
 * `apikey`, or a token minted from its Customer Secret as `Bearer`).
 */
interface GupshupRoute {
  own: boolean;
  appId: string;
  base: string;
  headers: Record<string, string>;
  /** The credential, for redaction from any error. */
  secret: string;
}

/**
 * WA-G: WhatsApp through Gupshup, a Meta Solution Partner, on its v3 "passthrough" API.
 *
 * WA-G2: the same class serves numbers on an organisation's OWN Gupshup account
 * (`creds.provider === 'gupshup_own'`): the same Meta-format sends to the self-serve API
 * (`/wa/app/{appId}/v3/msg` on `api.gupshup.io`), their templates listed but never made here, and
 * the same webhook. Only the base URL, the paths and how the credential is sent differ (`route`).
 *
 * Sends are Meta's own message JSON (the shared `meta-payloads.ts`) posted to
 * `/partner/app/{appId}/v3/message` with the app's token, and webhooks arrive in Meta's shape, so
 * the pipeline behind the provider is the same for both. What differs lives here: templates go
 * through Gupshup's own template API, files through its media endpoints, and webhooks carry no
 * signature (the route checks our secret header instead; see the controller).
 *
 * Never logs a token: errors go through `GupshupError`, which redacts them.
 */
@Injectable()
export class GupshupWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'gupshup';

  constructor(
    private readonly config: AppConfigService,
    private readonly meta: MetaWhatsAppProvider,
  ) {}

  /** Gupshup has no registration handshake. */
  verifyWebhookChallenge(): string | null {
    return null;
  }

  /**
   * The webhook's authentication: our secret header, compared in constant time. Gupshup signs
   * nothing, so a number's own random secret (set on its subscription) is what proves the call is
   * Gupshup's for that number. No secret means fail closed.
   */
  verifyRequest(req: Request, secret?: string): boolean {
    if (!secret) return false;
    const header = req.headers[GUPSHUP_SECRET_HEADER];
    const given = Array.isArray(header) ? header[0] : header;
    if (!given) return false;
    const left = Buffer.from(given, 'utf8');
    const right = Buffer.from(secret, 'utf8');
    return left.length === right.length && timingSafeEqual(left, right);
  }

  /**
   * v3 events are Meta's envelope, so Meta's parser reads them. Gupshup also sends each file's
   * `url` on its file manager, which Meta never does; it is added here for `downloadMedia`.
   */
  parseInbound(body: unknown): InboundWhatsAppMessage[] {
    const messages = this.meta.parseInbound(body);
    const urls = mediaUrls(body);
    return messages.map((m) => {
      const url = urls.get(m.providerMessageId);
      return m.media && url ? { ...m, media: { ...m.media, url } } : m;
    });
  }

  async sendText(
    to: string,
    body: string,
    creds?: WaNumberCredentials,
  ): Promise<{ providerMessageId: string }> {
    return this.postMessage(to, textContent(body), creds);
  }

  async sendInteractive(
    to: string,
    message: WhatsAppInteractive,
    creds?: WaNumberCredentials,
  ): Promise<{ providerMessageId: string }> {
    if (!whatsappInteractiveFits(message)) {
      throw new Error('The interactive message is outside WhatsApp limits');
    }
    return this.postMessage(to, interactiveContent(message), creds);
  }

  async sendMedia(
    to: string,
    media: WhatsAppMedia,
    creds?: WaNumberCredentials,
  ): Promise<{ providerMessageId: string }> {
    const problem = whatsappMediaProblem(media);
    if (problem) {
      throw new Error(`The file is outside WhatsApp limits: ${problem}`);
    }
    return this.postMessage(to, mediaContent(media), creds);
  }

  async sendTemplate(
    to: string,
    template: WhatsAppTemplateSend,
    creds?: WaNumberCredentials,
  ): Promise<{ providerMessageId: string }> {
    return this.postMessage(to, templateContent(template), creds);
  }

  /**
   * A file someone sent. The event's file-manager URL when it has one (only a gupshup.io https
   * address is fetched), else Gupshup's download by media id. Never retried by the caller: Gupshup
   * blocks an app's downloads for an hour after 20 bad requests.
   */
  async downloadMedia(
    mediaId: string,
    creds?: WaNumberCredentials,
    maxBytes = MAX_MEDIA_DOWNLOAD_BYTES,
    url?: string,
  ): Promise<{ data: Buffer; mimeType: string; sizeBytes: number }> {
    const route = this.route(creds);
    const app = encodeURIComponent(route.appId);
    const target =
      url && isGupshupFileUrl(url)
        ? url
        : `${route.base}${route.own ? `/wa/app/${app}` : `/partner/app/${app}`}/media/${encodeURIComponent(mediaId)}`;
    let response: { data: ArrayBuffer; headers?: Record<string, unknown> };
    try {
      response = await axios.get<ArrayBuffer>(target, {
        headers: route.headers,
        responseType: 'arraybuffer',
        maxContentLength: maxBytes,
        timeout: 15_000,
      });
    } catch (error) {
      throw new GupshupError('the media download', error, [route.secret]);
    }
    const data = Buffer.from(response.data);
    if (data.length > maxBytes) {
      throw new Error(`The file is over ${maxBytes} bytes`);
    }
    const type = String(response.headers?.['content-type'] ?? '');
    return {
      data,
      mimeType: type.split(';')[0].trim() || 'application/octet-stream',
      sizeBytes: data.length,
    };
  }

  /** Upload a file to Gupshup (up to 100 MB on their side) and get its media id. */
  async uploadMedia(
    file: { data: Buffer; mimeType: string; filename?: string },
    creds?: WaNumberCredentials,
  ): Promise<{ mediaId: string }> {
    const route = this.route(creds);
    if (route.own) {
      // Gupshup documents no self-serve upload; sends go by link (WA-A's signed links).
      throw new Error("Gupshup's self-serve API has no file upload.");
    }
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(file.data)], { type: file.mimeType }),
      file.filename ?? 'file',
    );
    form.append('file_type', file.mimeType);
    const data = await this.call<{ mediaId?: string }>(
      'post',
      `/partner/app/${encodeURIComponent(route.appId)}/media`,
      route,
      'the media upload',
      form,
      { timeout: 30_000 },
    );
    if (!data?.mediaId) {
      throw new Error('Gupshup accepted the upload but returned no media id');
    }
    return { mediaId: String(data.mediaId) };
  }

  /**
   * Every template on the app, from the paginated list (the unpaginated `/templates` list stops
   * on 14 Dec 2026). Pages start at 1; the next is asked for while a page comes back full.
   */
  async listTemplates(
    creds?: WaNumberCredentials,
  ): Promise<GupshupListedTemplate[]> {
    const route = this.route(creds);
    const app = encodeURIComponent(route.appId);
    const out: GupshupListedTemplate[] = [];
    // The partner list's pages start at 1; the self-serve list's at 0 (WA-G2).
    const first = route.own ? 0 : 1;
    for (let page = first; page < first + TEMPLATE_PAGES; page++) {
      const data = await this.call<{ templates?: GupshupTemplate[] }>(
        'get',
        route.own
          ? `/wa/app/${app}/template`
          : `/partner/app/${app}/template/list`,
        route,
        'the template list',
        undefined,
        { params: { pageNo: page, pageSize: TEMPLATE_PAGE_SIZE } },
      );
      const rows = data?.templates ?? [];
      out.push(...rows.map(fromGupshupTemplate));
      if (rows.length < TEMPLATE_PAGE_SIZE) break;
    }
    return out;
  }

  /**
   * Submit a template through Gupshup's template API. `id` is Meta's id when Gupshup already has
   * one (`externalId`), else empty: WA-B then matches Meta's status webhook by name and language.
   */
  async createTemplate(
    payload: Record<string, unknown>,
    creds?: WaNumberCredentials,
  ): Promise<{ id: string; status?: string; providerTemplateId?: string }> {
    const route = this.route(creds);
    if (route.own) throw new Error(OWN_ACCOUNT_TEMPLATES);
    const create = payload as {
      name: string;
      language: string;
      category: string;
      components: MetaTemplateComponent[];
    };
    const data = await this.call<{ template?: GupshupTemplate }>(
      'post',
      `/partner/app/${encodeURIComponent(route.appId)}/templates`,
      route,
      'the template',
      new URLSearchParams(toGupshupTemplateForm(create)),
    );
    const t = data?.template;
    if (!t?.id) {
      throw new Error('Gupshup accepted the template but returned no id');
    }
    return {
      id: t.externalId ? String(t.externalId) : '',
      ...(t.status ? { status: String(t.status) } : {}),
      providerTemplateId: String(t.id),
    };
  }

  /** Change a template by Gupshup's own id; Meta reviews it again. */
  async editTemplate(
    templateId: string,
    payload: Record<string, unknown>,
    creds?: WaNumberCredentials,
  ): Promise<void> {
    const route = this.route(creds);
    if (route.own) throw new Error(OWN_ACCOUNT_TEMPLATES);
    const edit = payload as {
      category: string;
      components: MetaTemplateComponent[];
    };
    await this.call(
      'put',
      `/partner/app/${encodeURIComponent(route.appId)}/templates/${encodeURIComponent(templateId)}`,
      route,
      'the template change',
      new URLSearchParams(toGupshupTemplateForm(edit)),
    );
  }

  /** The admin check: Gupshup's view of the number and its WhatsApp account (`/waba/info`). */
  async checkConnection(
    creds?: WaNumberCredentials,
  ): Promise<WhatsAppConnectionCheck> {
    let route: GupshupRoute;
    try {
      route = this.route(creds);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'not configured',
        subscribedApps: null,
      };
    }
    if (route.own) return this.checkOwn(route);
    try {
      const data = await this.call<{
        wabaInfo?: Record<string, string | undefined>;
      }>(
        'get',
        `/partner/app/${encodeURIComponent(route.appId)}/waba/info`,
        route,
        'the account lookup',
      );
      const info = data?.wabaInfo ?? {};
      return {
        ok: info.accountStatus !== 'BANNED',
        ...(info.accountStatus === 'BANNED'
          ? { error: 'Meta has banned this WhatsApp account.' }
          : {}),
        phoneNumber: {
          displayPhoneNumber: info.phone,
          verifiedName: info.verifiedName,
          qualityRating: info.phoneQuality,
          status: info.dockerStatus,
        },
        subscribedApps: null,
      };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Gupshup could not be reached',
        subscribedApps: null,
      };
    }
  }

  private async postMessage(
    to: string,
    content: Record<string, unknown>,
    creds?: WaNumberCredentials,
  ): Promise<{ providerMessageId: string }> {
    const route = this.route(creds);
    const app = encodeURIComponent(route.appId);
    const data = await this.call<{
      messages?: { id?: string }[];
      messageId?: string;
    }>(
      'post',
      route.own ? `/wa/app/${app}/v3/msg` : `/partner/app/${app}/v3/message`,
      route,
      'the send',
      metaMessageBody(to, content),
      // As Meta's: well under the inbound consumer's SQS visibility timeout.
      { timeout: 15_000 },
    );
    // Gupshup's own message id: the statuses that follow carry it as `gs_id`, which the webhook
    // puts where the existing code looks (`normaliseGupshupBody`).
    // The self-serve v3 answer is assumed Meta's shape; Gupshup's own `messageId` is read too.
    const providerMessageId = data?.messages?.[0]?.id ?? data?.messageId;
    if (!providerMessageId) {
      throw new Error('Gupshup accepted the send but returned no message id');
    }
    return { providerMessageId: String(providerMessageId) };
  }

  private async call<T>(
    method: 'get' | 'post' | 'put',
    path: string,
    route: GupshupRoute,
    action: string,
    body?: unknown,
    options: AxiosRequestConfig = {},
  ): Promise<T> {
    const url = `${route.base}${path}`;
    const config: AxiosRequestConfig = {
      timeout: 10_000,
      ...options,
      headers: {
        ...route.headers,
        ...(body instanceof URLSearchParams
          ? { 'Content-Type': 'application/x-www-form-urlencoded' }
          : body instanceof FormData || body === undefined
            ? {}
            : { 'Content-Type': 'application/json' }),
      },
    };
    try {
      const response =
        method === 'get'
          ? await axios.get<T>(url, config)
          : method === 'put'
            ? await axios.put<T>(url, body ?? {}, config)
            : await axios.post<T>(url, body ?? {}, config);
      return response.data;
    } catch (error) {
      throw new GupshupError(action, error, [route.secret]);
    }
  }

  /**
   * WA-G2: an own account's check. Its number and name (`business/profile`); a refused key or an
   * unknown app is "not ok" with Gupshup's words (redacted).
   */
  private async checkOwn(
    route: GupshupRoute,
  ): Promise<WhatsAppConnectionCheck> {
    try {
      const data = await this.call<Record<string, unknown>>(
        'get',
        `/wa/app/${encodeURIComponent(route.appId)}/business/profile`,
        route,
        'the account lookup',
      );
      const p = {
        ...((data?.profile as Record<string, unknown>) ?? {}),
        ...(data ?? {}),
      };
      const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
      return {
        ok: true,
        phoneNumber: {
          displayPhoneNumber: text(p.phoneNumber) ?? text(p.phone),
          verifiedName: text(p.wabaName),
        },
        subscribedApps: null,
      };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Gupshup could not be reached',
        subscribedApps: null,
      };
    }
  }

  /**
   * Where a number's calls go, and how they're signed. A Gupshup number without an app and a
   * credential can't do anything.
   */
  private route(creds?: WaNumberCredentials): GupshupRoute {
    if (!creds?.appId || !creds.accessToken) {
      throw new Error(
        'This WhatsApp number is not connected through Gupshup (no app or token).',
      );
    }
    if (creds.provider === 'gupshup_own') {
      return {
        own: true,
        appId: creds.appId,
        base: (
          this.config.gupshup.selfServeBaseUrl ?? 'https://api.gupshup.io'
        ).replace(/\/$/, ''),
        headers:
          creds.gupshupAuth === 'bearer'
            ? { Authorization: `Bearer ${creds.accessToken}` }
            : { apikey: creds.accessToken },
        secret: creds.accessToken,
      };
    }
    return {
      own: false,
      appId: creds.appId,
      base: (
        this.config.gupshup.baseUrl ?? 'https://partner.gupshup.io'
      ).replace(/\/$/, ''),
      headers: { Authorization: creds.accessToken },
      secret: creds.accessToken,
    };
  }
}

/** Each incoming file's file-manager URL, by its message id. */
function mediaUrls(body: unknown): Map<string, string> {
  const urls = new Map<string, string>();
  const entries =
    (
      body as {
        entry?: {
          changes?: {
            value?: { messages?: Record<string, unknown>[] };
          }[];
        }[];
      }
    )?.entry ?? [];
  for (const entry of entries) {
    for (const change of entry?.changes ?? []) {
      for (const message of change?.value?.messages ?? []) {
        const id = message?.id;
        const type = String(message?.type ?? '');
        const media = message?.[type] as { url?: unknown } | undefined;
        if (typeof id === 'string' && typeof media?.url === 'string') {
          urls.set(id, media.url);
        }
      }
    }
  }
  return urls;
}
