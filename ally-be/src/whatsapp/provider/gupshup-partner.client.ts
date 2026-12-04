import { Injectable } from '@nestjs/common';
import axios, { AxiosRequestConfig } from 'axios';
import { AppConfigService } from 'src/config/config.service';
import { GupshupError } from './gupshup-error';
import { GUPSHUP_SECRET_HEADER } from './gupshup-whatsapp.provider';

/** A partner token lasts 24 hours; it is renewed an hour early. */
const PARTNER_TOKEN_MS = 23 * 60 * 60 * 1000;

/**
 * The v3 subscription's modes: messages, every status, template and account events, and anything
 * new Gupshup adds (OTHERS, which also carries `user_preferences`). Not BILLING: billing events
 * carry no amounts (WA-G-FINDINGS §4).
 */
export const GUPSHUP_SUBSCRIPTION_MODES =
  'MESSAGE,SENT,DELIVERED,READ,FAILED,TEMPLATE,ACCOUNT,OTHERS';

export interface GupshupAppDetails {
  live: boolean;
  /** The number, when Gupshup shows it (it may be masked). */
  phone: string | null;
}

export interface GupshupWabaInfo {
  wabaId: string | null;
  phone: string | null;
  verifiedName: string | null;
  accountStatus: string | null;
  quality: string | null;
  messagingLimit: string | null;
}

/**
 * WA-G: every call to Gupshup's partner API that isn't a message, behind one client: the partner
 * token, creating an app, the embed signed link, the v3 subscription, the app's token, and what
 * Gupshup says about a live app.
 *
 * The partner token comes from `GUPSHUP_PARTNER_EMAIL` and `GUPSHUP_CLIENT_SECRET` and is cached in
 * this process only. Nothing here logs or returns a secret except `appToken`, whose caller stores
 * it encrypted at once. Errors are `GupshupError`s, which redact tokens.
 */
@Injectable()
export class GupshupPartnerClient {
  private partner: { token: string; expiresAt: number } | null = null;

  constructor(private readonly config: AppConfigService) {}

  /** Whether Ally's partner account is configured at all. */
  get configured(): boolean {
    const { partnerEmail, clientSecret } = this.config.gupshup;
    return Boolean(partnerEmail && clientSecret);
  }

  /** The partner token: logged in once a day, kept in memory. */
  async partnerToken(): Promise<string> {
    if (this.partner && this.partner.expiresAt > Date.now()) {
      return this.partner.token;
    }
    const { partnerEmail, clientSecret } = this.config.gupshup;
    if (!partnerEmail || !clientSecret) {
      throw new Error(
        "Ally's Gupshup partner account isn't configured (GUPSHUP_PARTNER_EMAIL, GUPSHUP_CLIENT_SECRET).",
      );
    }
    const data = await this.request<{ token?: string }>(
      'post',
      '/partner/account/login',
      'the partner login',
      new URLSearchParams({ email: partnerEmail, secret: clientSecret }),
    );
    if (!data?.token) throw new Error('Gupshup returned no partner token');
    this.partner = {
      token: data.token,
      expiresAt: Date.now() + PARTNER_TOKEN_MS,
    };
    return data.token;
  }

  /** Forget the cached partner token (after Gupshup refuses it). */
  forgetPartnerToken(): void {
    this.partner = null;
  }

  /**
   * A new app for one organisation's number. Template messaging is switched on (it starts off,
   * and templates can't be sent without it); Gupshup's opt-in page is switched off, because WA-B's
   * consent ledger is the only opt-in.
   */
  async createApp(name: string): Promise<{ appId: string }> {
    const { walletId } = this.config.gupshup;
    const form = new URLSearchParams({
      name,
      templateMessaging: 'true',
      disableOptinPrefUrl: 'true',
      ...(walletId ? { walletId } : {}),
    });
    const data = await this.withPartner<{ appId?: string }>(
      'post',
      '/partner/app',
      'the new app',
      form,
    );
    if (!data?.appId) throw new Error('Gupshup created no app id');
    return { appId: String(data.appId) };
  }

  /**
   * The link the person opens to sign up with Facebook, valid for 5 days. Gupshup allows 5 new
   * links and 40 regenerations per app, so `regenerate` is only for a link that has expired.
   */
  async embedLink(
    appId: string,
    opts: { user: string; lang?: string; regenerate?: boolean },
  ): Promise<{ link: string }> {
    const data = await this.withPartner<{ link?: string }>(
      'get',
      `/partner/app/${encodeURIComponent(appId)}/onboarding/embed/link`,
      'the sign-up link',
      undefined,
      {
        params: {
          user: opts.user,
          lang: opts.lang ?? 'English',
          regenerate: opts.regenerate ? 'true' : 'false',
        },
      },
    );
    if (!data?.link) throw new Error('Gupshup returned no sign-up link');
    return { link: String(data.link) };
  }

  /** The app's own token (long-lived). The caller stores it encrypted and never logs it. */
  async appToken(appId: string): Promise<string> {
    const data = await this.withPartner<{ token?: { token?: string } }>(
      'get',
      `/partner/app/${encodeURIComponent(appId)}/token`,
      'the app token',
    );
    const token = data?.token?.token;
    if (!token) throw new Error('Gupshup returned no app token');
    return String(token);
  }

  /**
   * Point the app's v3 webhooks at our per-number URL, with our secret as a header on every call
   * (Gupshup's `meta` field). v3 only: with v2 as well, every event would come twice.
   */
  async subscribeV3(
    appId: string,
    appToken: string,
    opts: { url: string; tag: string; secret: string },
  ): Promise<{ subscriptionId: string | null }> {
    const form = new URLSearchParams({
      modes: GUPSHUP_SUBSCRIPTION_MODES,
      tag: opts.tag,
      version: '3',
      url: opts.url,
      showOnUI: 'false',
      meta: JSON.stringify({ [GUPSHUP_SECRET_HEADER]: opts.secret }),
    });
    const data = await this.request<{ subscription?: { id?: unknown } }>(
      'post',
      `/partner/app/${encodeURIComponent(appId)}/subscription`,
      'the webhook subscription',
      form,
      { headers: { Authorization: appToken } },
    );
    const id = data?.subscription?.id;
    return {
      subscriptionId: id === undefined || id === null ? null : String(id),
    };
  }

  /**
   * Remove ONE webhook subscription, by its id (a disconnect, or a setup stopped). WA-G2: never
   * the app's whole list, which may also feed the organisation's other systems.
   */
  async deleteSubscription(
    appId: string,
    appToken: string,
    subscriptionId: string,
  ): Promise<void> {
    await this.request(
      'delete',
      `/partner/app/${encodeURIComponent(appId)}/subscription/${encodeURIComponent(subscriptionId)}`,
      'the webhook removal',
      undefined,
      { headers: { Authorization: appToken } },
    );
  }

  /** Whether the app has gone live, and its number as Gupshup shows it. */
  async appDetails(appId: string): Promise<GupshupAppDetails> {
    const data = await this.withPartner<{
      appDetails?: { live?: unknown; phone?: unknown };
    }>('get', `/partner/app/${encodeURIComponent(appId)}/details`, 'the app');
    const details = data?.appDetails ?? {};
    return {
      live: details.live === true || details.live === 'true',
      phone: typeof details.phone === 'string' ? details.phone : null,
    };
  }

  /** The live app's WhatsApp account: its id, number, display name and health. */
  async wabaInfo(appId: string, appToken: string): Promise<GupshupWabaInfo> {
    const data = await this.request<{
      wabaInfo?: Record<string, unknown>;
    }>(
      'get',
      `/partner/app/${encodeURIComponent(appId)}/waba/info`,
      'the account lookup',
      undefined,
      { headers: { Authorization: appToken } },
    );
    const info = data?.wabaInfo ?? {};
    const text = (key: string) =>
      typeof info[key] === 'string' && info[key] ? String(info[key]) : null;
    return {
      wabaId: text('wabaId'),
      phone: text('phone'),
      verifiedName: text('verifiedName'),
      accountStatus: text('accountStatus'),
      quality: text('phoneQuality'),
      messagingLimit: text('messagingLimit'),
    };
  }

  /** Business-scoped IDs on v3 webhooks (WA-A §4). Only for a live app. */
  async enableBusinessScopedIds(
    appId: string,
    appToken: string,
  ): Promise<void> {
    await this.request(
      'put',
      `/partner/app/${encodeURIComponent(appId)}/config/bsuid`,
      'the business-scoped ID setting',
      { enableBSUIDV3: true },
      { headers: { Authorization: `Bearer ${appToken}` } },
    );
  }

  /** The wallet's balance, for Ally admins. */
  async walletBalance(
    appId: string,
    appToken: string,
  ): Promise<{ currency: string; balance: number } | null> {
    const data = await this.request<{
      walletResponse?: { currency?: unknown; currentBalance?: unknown };
    }>(
      'get',
      `/partner/app/${encodeURIComponent(appId)}/wallet/balance`,
      'the wallet balance',
      undefined,
      { headers: { Authorization: appToken } },
    );
    const wallet = data?.walletResponse;
    const balance = Number(wallet?.currentBalance);
    if (!wallet || !Number.isFinite(balance)) return null;
    return { currency: String(wallet.currency ?? 'USD'), balance };
  }

  /** A partner-token call. A refused token is forgotten and the call tried once more. */
  private async withPartner<T>(
    method: 'get' | 'post',
    path: string,
    action: string,
    body?: unknown,
    options: AxiosRequestConfig = {},
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const token = await this.partnerToken();
      try {
        return await this.request<T>(method, path, action, body, {
          ...options,
          // Gupshup's pages show the partner token both ways; both are sent.
          headers: { token, Authorization: token },
        });
      } catch (error) {
        const status = (error as GupshupError).response?.status;
        if (status === 401 && attempt === 0) {
          this.forgetPartnerToken();
          continue;
        }
        throw error;
      }
    }
  }

  private async request<T>(
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    action: string,
    body?: unknown,
    options: AxiosRequestConfig = {},
  ): Promise<T> {
    const base = (
      this.config.gupshup.baseUrl ?? 'https://partner.gupshup.io'
    ).replace(/\/$/, '');
    const config: AxiosRequestConfig = {
      timeout: 15_000,
      ...options,
      headers: {
        ...(body instanceof URLSearchParams
          ? { 'Content-Type': 'application/x-www-form-urlencoded' }
          : body !== undefined
            ? { 'Content-Type': 'application/json' }
            : {}),
        ...(options.headers ?? {}),
      },
    };
    const url = `${base}${path}`;
    try {
      const response =
        method === 'get'
          ? await axios.get<T>(url, config)
          : method === 'delete'
            ? await axios.delete<T>(url, config)
            : method === 'put'
              ? await axios.put<T>(url, body ?? {}, config)
              : await axios.post<T>(url, body ?? {}, config);
      return response.data;
    } catch (error) {
      throw new GupshupError(action, error);
    }
  }
}
