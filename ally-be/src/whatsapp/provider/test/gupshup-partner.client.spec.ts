import axios from 'axios';
import { recordedWebhook } from '../../test/fixtures/recorded';
import {
  GUPSHUP_SUBSCRIPTION_MODES,
  GupshupPartnerClient,
} from '../gupshup-partner.client';
import { GupshupError } from '../gupshup-error';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const BASE = 'https://partner.gupshup.io';
const APP = '07c7c72d-20e3-4ff9-a5a1-000000000001';
const APP_TOKEN = 'sk_fakeapptoken0000000000000000001';
const SECRET = 'client-secret-value';
const partner = (name: string) => ({
  data: recordedWebhook(`gupshup/partner/${name}`),
});
const PARTNER_TOKEN = recordedWebhook('gupshup/partner/login').token as string;

const httpError = (status: number, message: string) =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data: { status: 'error', message } },
  });

/** WA-G §5: the partner calls, against recorded responses. Nothing is called live. */
describe('WA-G GupshupPartnerClient', () => {
  const config = (overrides: Record<string, unknown> = {}) =>
    ({
      gupshup: {
        partnerEmail: 'partner@example.com',
        clientSecret: SECRET,
        baseUrl: BASE,
        ...overrides,
      },
    }) as never;
  let client: GupshupPartnerClient;

  beforeEach(() => {
    jest.resetAllMocks();
    client = new GupshupPartnerClient(config());
  });

  /** Every request the client made, as text, to prove no secret travels where it shouldn't. */
  const allLogged = () =>
    JSON.stringify([
      ...mockedAxios.get.mock.calls.map((c) => c[0]),
      ...mockedAxios.post.mock.calls.map((c) => c[0]),
    ]);

  describe('the partner token', () => {
    it('logs in with the email and client secret, once, then reuses the token', async () => {
      mockedAxios.post.mockResolvedValueOnce(partner('login'));
      expect(await client.partnerToken()).toBe(PARTNER_TOKEN);
      expect(await client.partnerToken()).toBe(PARTNER_TOKEN);
      expect(mockedAxios.post).toHaveBeenCalledTimes(1);
      const [url, body, options] = mockedAxios.post.mock.calls[0];
      expect(url).toBe(`${BASE}/partner/account/login`);
      expect(Object.fromEntries(body as URLSearchParams)).toEqual({
        email: 'partner@example.com',
        secret: SECRET,
      });
      expect(options?.headers).toEqual({
        'Content-Type': 'application/x-www-form-urlencoded',
      });
      // The secret goes in the body only, never in a URL.
      expect(allLogged()).not.toContain(SECRET);
    });

    it('is not configured without an email or secret, and says so without calling', async () => {
      client = new GupshupPartnerClient(config({ clientSecret: undefined }));
      expect(client.configured).toBe(false);
      await expect(client.partnerToken()).rejects.toThrow(/isn't configured/);
      expect(mockedAxios.post).not.toHaveBeenCalled();
    });

    it("never puts the secret in a failed login's error", async () => {
      mockedAxios.post.mockRejectedValueOnce(
        httpError(403, 'Failed to authenticate'),
      );
      const error = await client.partnerToken().catch((e) => e);
      expect(error).toBeInstanceOf(GupshupError);
      expect(error.message).toContain('Failed to authenticate');
      expect(error.message).not.toContain(SECRET);
    });

    it('logs in again once when Gupshup refuses the cached token', async () => {
      mockedAxios.post
        .mockResolvedValueOnce(partner('login'))
        .mockResolvedValueOnce(partner('login'));
      mockedAxios.get
        .mockRejectedValueOnce(httpError(401, 'Authentication Failed'))
        .mockResolvedValueOnce(partner('app-details-live'));
      const details = await client.appDetails(APP);
      expect(details.live).toBe(true);
      expect(mockedAxios.post).toHaveBeenCalledTimes(2);
      expect(mockedAxios.get).toHaveBeenCalledTimes(2);
    });

    it('does not loop when the fresh token is refused too', async () => {
      mockedAxios.post.mockResolvedValue(partner('login'));
      mockedAxios.get.mockRejectedValue(
        httpError(401, 'Authentication Failed'),
      );
      await expect(client.appDetails(APP)).rejects.toThrow(/HTTP 401/);
      expect(mockedAxios.get).toHaveBeenCalledTimes(2);
    });
  });

  describe('setting up an app', () => {
    beforeEach(() => mockedAxios.post.mockResolvedValueOnce(partner('login')));

    it('creates the app with template messaging on and Gupshup opt-in off', async () => {
      mockedAxios.post.mockResolvedValueOnce(partner('create-app'));
      expect(await client.createApp('Ally00000000')).toEqual({ appId: APP });
      const [url, body, options] = mockedAxios.post.mock.calls[1];
      expect(url).toBe(`${BASE}/partner/app`);
      expect(Object.fromEntries(body as URLSearchParams)).toEqual({
        name: 'Ally00000000',
        templateMessaging: 'true',
        disableOptinPrefUrl: 'true',
      });
      expect(options?.headers).toMatchObject({ token: PARTNER_TOKEN });
    });

    it('bills a new app to the configured wallet', async () => {
      client = new GupshupPartnerClient(config({ walletId: 'wallet-7' }));
      mockedAxios.post.mockResolvedValueOnce(partner('create-app'));
      await client.createApp('Ally00000000');
      expect(
        Object.fromEntries(mockedAxios.post.mock.calls[1][1] as URLSearchParams)
          .walletId,
      ).toBe('wallet-7');
    });

    it('gets the sign-up link, regenerating only when asked', async () => {
      mockedAxios.get
        .mockResolvedValueOnce(partner('embed-link'))
        .mockResolvedValueOnce(partner('embed-link'));
      const { link } = await client.embedLink(APP, { user: 'Ally' });
      expect(link).toMatch(/^https:\/\/partner\.gupshup\.io\/embed/);
      expect(mockedAxios.get.mock.calls[0][0]).toBe(
        `${BASE}/partner/app/${APP}/onboarding/embed/link`,
      );
      expect(mockedAxios.get.mock.calls[0][1]?.params).toEqual({
        user: 'Ally',
        lang: 'English',
        regenerate: 'false',
      });
      await client.embedLink(APP, {
        user: 'Ally',
        lang: 'Hindi',
        regenerate: true,
      });
      expect(mockedAxios.get.mock.calls[1][1]?.params).toMatchObject({
        lang: 'Hindi',
        regenerate: 'true',
      });
    });

    it("gets the app's token", async () => {
      mockedAxios.get.mockResolvedValueOnce(partner('app-token'));
      expect(await client.appToken(APP)).toBe(APP_TOKEN);
      expect(mockedAxios.get.mock.calls[0][0]).toBe(
        `${BASE}/partner/app/${APP}/token`,
      );
    });

    it('subscribes v3 only, with our secret as a header Gupshup sends back', async () => {
      // The subscription is the app's own call: no partner login is needed.
      mockedAxios.post.mockReset();
      mockedAxios.post.mockResolvedValueOnce(partner('subscription'));
      const result = await client.subscribeV3(APP, APP_TOKEN, {
        url: 'https://api.example.test/api/v1/webhook/whatsapp/gupshup/KEY',
        tag: 'ally-1234',
        secret: 'per-number-secret',
      });
      expect(result).toEqual({ subscriptionId: '8166' });
      const [url, body, options] = mockedAxios.post.mock.calls[0];
      expect(url).toBe(`${BASE}/partner/app/${APP}/subscription`);
      expect(options?.headers).toMatchObject({ Authorization: APP_TOKEN });
      expect(Object.fromEntries(body as URLSearchParams)).toEqual({
        modes: GUPSHUP_SUBSCRIPTION_MODES,
        tag: 'ally-1234',
        version: '3',
        url: 'https://api.example.test/api/v1/webhook/whatsapp/gupshup/KEY',
        showOnUI: 'false',
        meta: JSON.stringify({ 'x-ally-webhook-secret': 'per-number-secret' }),
      });
      expect(GUPSHUP_SUBSCRIPTION_MODES).not.toContain('BILLING');
    });

    it('removes ONE subscription, by its id, never the whole list (WA-G2)', async () => {
      mockedAxios.delete.mockResolvedValueOnce({ data: { status: 'success' } });
      await client.deleteSubscription(APP, APP_TOKEN, '8166');
      expect(mockedAxios.delete).toHaveBeenCalledTimes(1);
      expect(mockedAxios.delete).toHaveBeenCalledWith(
        `${BASE}/partner/app/${APP}/subscription/8166`,
        expect.objectContaining({ headers: { Authorization: APP_TOKEN } }),
      );
    });
  });

  describe('a live app', () => {
    it('reads whether it is live', async () => {
      mockedAxios.post.mockResolvedValueOnce(partner('login'));
      mockedAxios.get.mockResolvedValueOnce(partner('app-details-live'));
      expect(await client.appDetails(APP)).toEqual({
        live: true,
        phone: '9178******05',
      });
    });

    it('reads the WhatsApp account', async () => {
      mockedAxios.get.mockResolvedValueOnce(partner('waba-info'));
      expect(await client.wabaInfo(APP, APP_TOKEN)).toEqual({
        wabaId: '116676371511027',
        phone: '917835039205',
        verifiedName: 'Sukoon Clinic',
        accountStatus: 'ACTIVE',
        quality: 'GREEN',
        messagingLimit: 'TIER_250',
      });
    });

    it('switches business-scoped IDs on for v3', async () => {
      mockedAxios.put.mockResolvedValueOnce({ data: { status: 'success' } });
      await client.enableBusinessScopedIds(APP, APP_TOKEN);
      const [url, body, options] = mockedAxios.put.mock.calls[0];
      expect(url).toBe(`${BASE}/partner/app/${APP}/config/bsuid`);
      expect(body).toEqual({ enableBSUIDV3: true });
      expect(options?.headers).toMatchObject({
        Authorization: `Bearer ${APP_TOKEN}`,
      });
    });

    it('reads the wallet balance', async () => {
      mockedAxios.get.mockResolvedValueOnce(partner('wallet-balance'));
      expect(await client.walletBalance(APP, APP_TOKEN)).toEqual({
        currency: 'USD',
        balance: 42.5,
      });
    });
  });
});
