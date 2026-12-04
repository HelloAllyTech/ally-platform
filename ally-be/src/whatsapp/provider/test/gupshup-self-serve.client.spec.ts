import axios from 'axios';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { GupshupError } from '../gupshup-error';
import {
  GUPSHUP_OWN_SUBSCRIPTION_MODES,
  GupshupSelfServeClient,
  gupshupOwnHeaders,
  isAuthRefused,
  isUnsupported,
} from '../gupshup-self-serve.client';
import { GUPSHUP_SECRET_HEADER } from '../gupshup-whatsapp.provider';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const BASE = 'https://api.gupshup.io';
const APP = '07c7c72d-20e3-4ff9-a5a1-000000000002';
/** Made up, in the shape of a self-serve key (32 lowercase letters and digits), never a real one. */
const API_KEY = 'fakeapikey'.padEnd(32, '0');
const SECRET = 'fake-customer-secret-0000000001';
const own = (name: string) => ({
  data: recordedWebhook(`gupshup/own/${name}`),
});
const httpError = (status: number, data: unknown) =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data },
  });

/** WA-G2: calls to an organisation's own Gupshup account, against recorded responses only. */
describe('WA-G2 GupshupSelfServeClient', () => {
  const client = new GupshupSelfServeClient({
    gupshup: { selfServeBaseUrl: BASE },
  } as never);
  const key = { kind: 'api_key' as const, value: API_KEY };

  beforeEach(() => jest.resetAllMocks());

  it('signs with the apikey header, or a Bearer token from the Customer Secret', () => {
    expect(gupshupOwnHeaders(key)).toEqual({ apikey: API_KEY });
    expect(gupshupOwnHeaders({ kind: 'bearer', value: 'tok' })).toEqual({
      Authorization: 'Bearer tok',
    });
  });

  it('mints a Customer App Token with the secret in its header, never in the URL', async () => {
    mockedAxios.post.mockResolvedValueOnce(own('app-token'));
    const { token, expiresAt } = await client.mintAppToken(APP, SECRET);
    expect(token).toBe('fake-customer-app-token-for-tests');
    expect(expiresAt.toISOString()).toBe('2026-12-05T10:15:00.000Z');
    const [url, , config] = mockedAxios.post.mock.calls[0];
    expect(url).toBe(`${BASE}/wa/app/${APP}/auth/app-token`);
    expect(url).not.toContain(SECRET);
    expect(config?.headers).toMatchObject({ 'X-Customer-Secret': SECRET });
  });

  it('a refused secret is an auth refusal, with the secret redacted from the error', async () => {
    mockedAxios.post.mockRejectedValueOnce(
      httpError(401, { status: 'error', message: `bad secret ${SECRET}` }),
    );
    const error = await client.mintAppToken(APP, SECRET).catch((e) => e);
    expect(error).toBeInstanceOf(GupshupError);
    expect(isAuthRefused(error)).toBe(true);
    expect(error.message).not.toContain(SECRET);
  });

  it("reads the app's number and names from its profile", async () => {
    mockedAxios.get.mockResolvedValueOnce(own('business-profile'));
    const profile = await client.appProfile(APP, key);
    expect(profile).toEqual({
      phone: '917835039205',
      wabaName: 'Sukoon Clinic',
      wabaId: '116676371511027',
      businessName: 'Sukoon Health Pvt Ltd',
    });
    expect(mockedAxios.get.mock.calls[0][0]).toBe(
      `${BASE}/wa/app/${APP}/business/profile`,
    );
    expect(mockedAxios.get.mock.calls[0][1]?.headers).toMatchObject({
      apikey: API_KEY,
    });
  });

  it('falls back to business details for the business name', async () => {
    mockedAxios.get
      .mockResolvedValueOnce({
        data: { status: 'success', phoneNumber: '917835039205' },
      })
      .mockResolvedValueOnce(own('business-details'));
    const profile = await client.appProfile(APP, key);
    expect(profile.businessName).toBe('Sukoon Health Pvt Ltd');
    expect(profile.wabaName).toBeNull();
  });

  it('a wrong key (401) and an unknown app (400) are told apart', async () => {
    mockedAxios.get.mockRejectedValueOnce(
      httpError(401, own('error-auth').data),
    );
    const wrongKey = await client.appProfile(APP, key).catch((e) => e);
    expect(isAuthRefused(wrongKey)).toBe(true);
    expect(wrongKey.message).not.toContain(API_KEY);
    mockedAxios.get.mockRejectedValueOnce(
      httpError(400, own('error-app').data),
    );
    const wrongApp = await client.appProfile(APP, key).catch((e) => e);
    expect(isAuthRefused(wrongApp)).toBe(false);
    expect(wrongApp.response.status).toBe(400);
  });

  it("adds Ally's v3 subscription with our secret header and doCheck", async () => {
    mockedAxios.post.mockResolvedValueOnce(own('subscription'));
    const { subscriptionId } = await client.subscribeV3(APP, key, {
      url: 'https://api.example.test/api/v1/webhook/whatsapp/gupshup/KEY',
      tag: 'ally-1a2b3c4d',
      secret: 'per-number-secret-value',
    });
    expect(subscriptionId).toBe('9031');
    const [url, form] = mockedAxios.post.mock.calls[0];
    expect(url).toBe(`${BASE}/wa/app/${APP}/subscription`);
    expect(Object.fromEntries(form as URLSearchParams)).toEqual({
      url: 'https://api.example.test/api/v1/webhook/whatsapp/gupshup/KEY',
      tag: 'ally-1a2b3c4d',
      version: '3',
      modes: GUPSHUP_OWN_SUBSCRIPTION_MODES,
      doCheck: 'true',
      meta: JSON.stringify({
        [GUPSHUP_SECRET_HEADER]: 'per-number-secret-value',
      }),
    });
    // Self-serve has no FAILED or BILLING mode to ask for.
    expect(GUPSHUP_OWN_SUBSCRIPTION_MODES).not.toMatch(/FAILED|BILLING/);
  });

  it('no self-serve subscription call (404) reads as unsupported, so the setup falls back', async () => {
    mockedAxios.post.mockRejectedValueOnce(httpError(404, 'Not Found'));
    const error = await client
      .subscribeV3(APP, key, {
        url: 'https://x.test/a',
        tag: 't',
        secret: 's'.repeat(32),
      })
      .catch((e) => e);
    expect(isUnsupported(error)).toBe(true);
  });

  it('lists the subscriptions, and deletes one by its id only', async () => {
    mockedAxios.get.mockResolvedValueOnce(own('subscription-list'));
    const subs = await client.listSubscriptions(APP, key);
    expect(subs.map((s) => [s.id, s.tag, s.version])).toEqual([
      ['77', 'crm', 2],
      ['9031', 'ally-1a2b3c4d', 3],
    ]);
    mockedAxios.delete.mockResolvedValueOnce({ data: { status: 'success' } });
    await client.deleteSubscription(APP, key, '77');
    expect(mockedAxios.delete).toHaveBeenCalledTimes(1);
    expect(mockedAxios.delete.mock.calls[0][0]).toBe(
      `${BASE}/wa/app/${APP}/subscription/77`,
    );
  });

  it('knows whether the account has an approved template', async () => {
    mockedAxios.get.mockResolvedValueOnce(own('template-list'));
    await expect(client.hasApprovedTemplate(APP, key)).resolves.toBe(true);
    expect(mockedAxios.get.mock.calls[0][1]?.params).toEqual({
      pageNo: 0,
      pageSize: 100,
    });
    mockedAxios.get.mockResolvedValueOnce({ data: { templates: [] } });
    await expect(client.hasApprovedTemplate(APP, key)).resolves.toBe(false);
  });

  it("reads the business's blocked people as phone numbers", async () => {
    mockedAxios.get.mockResolvedValueOnce(own('blocklist'));
    await expect(client.blockedPhones(APP, key)).resolves.toEqual([
      '919811122233',
      '919844455566',
    ]);
    expect(mockedAxios.get.mock.calls[0][0]).toBe(
      `${BASE}/wa/app/${APP}/user/blocklist`,
    );
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
  });
});
