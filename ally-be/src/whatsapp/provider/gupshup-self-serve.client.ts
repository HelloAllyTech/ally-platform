import { Injectable } from '@nestjs/common';
import axios, { AxiosRequestConfig } from 'axios';
import { AppConfigService } from 'src/config/config.service';
import { GupshupError } from './gupshup-error';
import { GUPSHUP_SECRET_HEADER } from './gupshup-whatsapp.provider';

/**
 * WA-G2: how a call to an organisation's own Gupshup account is signed. 'api_key': the account's
 * static key, in Gupshup's `apikey` header (stops 31 March 2027); 'bearer': a 24-hour Customer App
 * Token minted from the account's Customer Secret.
 */
export interface GupshupOwnAuth {
  kind: 'api_key' | 'bearer';
  value: string;
}

/** The headers that sign a self-serve call. */
export function gupshupOwnHeaders(
  auth: GupshupOwnAuth,
): Record<string, string> {
  return auth.kind === 'bearer'
    ? { Authorization: `Bearer ${auth.value}` }
    : { apikey: auth.value };
}

/**
 * The self-serve subscription's modes. Gupshup's self-serve list has no FAILED (its docs say Failed
 * and Enqueued events need no subscription); OTHERS carries anything new.
 */
export const GUPSHUP_OWN_SUBSCRIPTION_MODES =
  'MESSAGE,SENT,DELIVERED,READ,TEMPLATE,ACCOUNT,OTHERS';

/** A webhook subscription on the app, as the setup shows it. */
export interface GupshupSubscription {
  id: string;
  url: string;
  tag: string | null;
  version: number | null;
  active: boolean;
}

/** What Gupshup says about the app: its number and names, when it says. */
export interface GupshupOwnAppProfile {
  phone: string | null;
  wabaName: string | null;
  wabaId: string | null;
  businessName: string | null;
}

/** A call Gupshup doesn't have for self-serve (404 or 405): the caller falls back. */
export function isUnsupported(error: unknown): boolean {
  const status = (error as GupshupError)?.response?.status;
  return status === 404 || status === 405;
}

/** The key, secret or token was refused (401 or 403). */
export function isAuthRefused(error: unknown): boolean {
  const status = (error as GupshupError)?.response?.status;
  return status === 401 || status === 403;
}

/**
 * WA-G2: every call to an organisation's own Gupshup account (the self-serve API,
 * `https://api.gupshup.io`) that isn't a message: minting a token from the Customer Secret,
 * reading the app's number and name, its subscriptions and its blocked people.
 *
 * Documented by Gupshup: the token, the templates list, business details, the blocked list and
 * creating a subscription. Not documented for self-serve (built as the partner API's shape, and
 * every caller copes with a 404): listing and deleting subscriptions, and `business/profile`'s
 * fields. See WA-G-FINDINGS, "WA-G2 decisions", for what to check live.
 *
 * Nothing here logs or returns a key, secret or token except `mintAppToken`, whose caller stores it
 * encrypted at once. Errors are `GupshupError`s with the credential redacted.
 */
@Injectable()
export class GupshupSelfServeClient {
  constructor(private readonly config: AppConfigService) {}

  /** A Customer App Token (24 hours) from the account's Customer Secret. */
  async mintAppToken(
    appId: string,
    customerSecret: string,
  ): Promise<{ token: string; expiresAt: Date }> {
    const data = await this.request<{ token?: unknown; expiresAt?: unknown }>(
      'post',
      `/wa/app/${encodeURIComponent(appId)}/auth/app-token`,
      'the app token',
      { 'X-Customer-Secret': customerSecret },
      [customerSecret],
    );
    const token = typeof data?.token === 'string' ? data.token : '';
    if (!token) throw new Error('Gupshup returned no app token');
    const parsed = new Date(String(data?.expiresAt ?? ''));
    // No readable expiry: assume Gupshup's documented 24 hours.
    const expiresAt = Number.isNaN(parsed.getTime())
      ? new Date(Date.now() + 24 * 60 * 60 * 1000)
      : parsed;
    return { token, expiresAt };
  }

  /**
   * The app's number and names. `business/profile` (number, WhatsApp account name and id; its
   * documented fields and sample disagree, so both shapes are read) and `business` (the business
   * name). A refused key throws; a field Gupshup doesn't give is null.
   */
  async appProfile(
    appId: string,
    auth: GupshupOwnAuth,
  ): Promise<GupshupOwnAppProfile> {
    const id = encodeURIComponent(appId);
    const profile = await this.request<Record<string, unknown>>(
      'get',
      `/wa/app/${id}/business/profile`,
      'the app lookup',
      gupshupOwnHeaders(auth),
      [auth.value],
    );
    const p = {
      ...((profile?.profile as Record<string, unknown>) ?? {}),
      ...(profile ?? {}),
    };
    let businessName = str(p.businessName);
    if (!businessName) {
      businessName = await this.request<{ business?: { name?: unknown } }>(
        'get',
        `/wa/app/${id}/business`,
        'the business lookup',
        gupshupOwnHeaders(auth),
        [auth.value],
      )
        .then((d) => str(d?.business?.name))
        .catch(() => null);
    }
    return {
      phone: str(p.phoneNumber) ?? str(p.phone),
      wabaName: str(p.wabaName) ?? str(p.verifiedName),
      wabaId: str(p.wabaId),
      businessName,
    };
  }

  /** The app's webhook subscriptions. Throws an unsupported error (404) when Gupshup has no list. */
  async listSubscriptions(
    appId: string,
    auth: GupshupOwnAuth,
  ): Promise<GupshupSubscription[]> {
    const data = await this.request<{ subscriptions?: unknown }>(
      'get',
      `/wa/app/${encodeURIComponent(appId)}/subscription`,
      'the webhook list',
      gupshupOwnHeaders(auth),
      [auth.value],
    );
    const rows = Array.isArray(data?.subscriptions) ? data.subscriptions : [];
    return rows
      .map((row) => row as Record<string, unknown>)
      .filter((row) => row.id !== undefined && row.id !== null)
      .map((row) => ({
        id: String(row.id),
        url: str(row.url) ?? '',
        tag: str(row.tag),
        version: Number.isFinite(Number(row.version))
          ? Number(row.version)
          : null,
        active: row.active !== false,
      }));
  }

  /**
   * Ally's v3 subscription on the app, with our secret as a header (`meta`, which the partner API
   * honours; the self-serve page doesn't list it, so whether it arrives is checked live, and the
   * webhook copes either way). `doCheck` makes Gupshup refuse a URL it already has.
   */
  async subscribeV3(
    appId: string,
    auth: GupshupOwnAuth,
    opts: { url: string; tag: string; secret: string },
  ): Promise<{ subscriptionId: string | null }> {
    const form = new URLSearchParams({
      url: opts.url,
      tag: opts.tag,
      version: '3',
      modes: GUPSHUP_OWN_SUBSCRIPTION_MODES,
      doCheck: 'true',
      meta: JSON.stringify({ [GUPSHUP_SECRET_HEADER]: opts.secret }),
    });
    const data = await this.request<{
      subscription?: { id?: unknown };
      id?: unknown;
    }>(
      'post',
      `/wa/app/${encodeURIComponent(appId)}/subscription`,
      'the webhook subscription',
      gupshupOwnHeaders(auth),
      [auth.value, opts.secret],
      form,
    );
    const id = data?.subscription?.id ?? data?.id;
    return {
      subscriptionId: id === undefined || id === null ? null : String(id),
    };
  }

  /** Remove ONE subscription, by its id. Never the app's whole list. */
  async deleteSubscription(
    appId: string,
    auth: GupshupOwnAuth,
    subscriptionId: string,
  ): Promise<void> {
    await this.request(
      'delete',
      `/wa/app/${encodeURIComponent(appId)}/subscription/${encodeURIComponent(subscriptionId)}`,
      'the webhook removal',
      gupshupOwnHeaders(auth),
      [auth.value],
    );
  }

  /** Whether the app has an approved template (the setup's templates step). */
  async hasApprovedTemplate(
    appId: string,
    auth: GupshupOwnAuth,
  ): Promise<boolean> {
    const data = await this.request<{ templates?: { status?: unknown }[] }>(
      'get',
      `/wa/app/${encodeURIComponent(appId)}/template`,
      'the template list',
      gupshupOwnHeaders(auth),
      [auth.value],
      undefined,
      { params: { pageNo: 0, pageSize: 100 } },
    );
    return (data?.templates ?? []).some(
      (t) => String(t?.status ?? '').toUpperCase() === 'APPROVED',
    );
  }

  /**
   * Everyone the business blocked on this number, as phone numbers (digits only). Pages of 100,
   * at most 50 pages; stops early when Gupshup gives no next page.
   */
  async blockedPhones(appId: string, auth: GupshupOwnAuth): Promise<string[]> {
    const out: string[] = [];
    let after: string | undefined;
    for (let page = 0; page < 50; page++) {
      const data = await this.request<Record<string, unknown>>(
        'get',
        `/wa/app/${encodeURIComponent(appId)}/user/blocklist`,
        'the blocked list',
        gupshupOwnHeaders(auth),
        [auth.value],
        undefined,
        { params: { limit: 100, ...(after ? { after } : {}) } },
      );
      const rows = (
        Array.isArray(data?.data)
          ? data.data
          : Array.isArray(data?.users)
            ? data.users
            : Array.isArray(data?.blockedUsers)
              ? data.blockedUsers
              : []
      ) as Record<string, unknown>[];
      for (const row of rows) {
        const phone = String(
          row?.wa_id ?? row?.phone ?? row?.user ?? '',
        ).replace(/[^\d]/g, '');
        if (phone.length >= 8) out.push(phone);
      }
      const paging = data?.paging as
        | { cursors?: { after?: unknown }; next?: unknown }
        | undefined;
      const next = paging?.cursors?.after ?? data?.after;
      if (!rows.length || !next || (paging && !paging.next)) break;
      after = String(next);
    }
    return out;
  }

  private async request<T>(
    method: 'get' | 'post' | 'delete',
    path: string,
    action: string,
    headers: Record<string, string>,
    secrets: string[],
    body?: unknown,
    options: AxiosRequestConfig = {},
  ): Promise<T> {
    const base = (
      this.config.gupshup.selfServeBaseUrl ?? 'https://api.gupshup.io'
    ).replace(/\/$/, '');
    const config: AxiosRequestConfig = {
      timeout: 15_000,
      ...options,
      headers: {
        ...(body instanceof URLSearchParams
          ? { 'Content-Type': 'application/x-www-form-urlencoded' }
          : {}),
        ...headers,
      },
    };
    const url = `${base}${path}`;
    try {
      const response =
        method === 'get'
          ? await axios.get<T>(url, config)
          : method === 'delete'
            ? await axios.delete<T>(url, config)
            : await axios.post<T>(url, body ?? {}, config);
      return response.data;
    } catch (error) {
      throw new GupshupError(action, error, secrets);
    }
  }
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
