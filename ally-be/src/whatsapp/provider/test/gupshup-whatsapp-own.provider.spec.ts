import axios from 'axios';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { GupshupWhatsAppProvider } from '../gupshup-whatsapp.provider';
import { MetaWhatsAppProvider } from '../meta-whatsapp.provider';
import { WhatsAppProviderRouter } from '../whatsapp-provider.router';
import { normaliseGupshupBody } from '../../util/gupshup-webhook';
import { WaNumberCredentials } from '../../type/whatsapp-provider.interface';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const SELF = 'https://api.gupshup.io';
const PARTNER = 'https://partner.gupshup.io';
const ownCreds = (
  n: number,
  auth: 'api_key' | 'bearer' = 'api_key',
): WaNumberCredentials => ({
  provider: 'gupshup_own',
  appId: `07c7c72d-20e3-4ff9-a5a1-00000000010${n}`,
  accessToken: `fakekey${n}`.padEnd(32, '0'),
  gupshupAuth: auth,
  phoneNumberId: `10552304597084${n}`,
  businessAccountId: '116676371511027',
});
const partnerCreds: WaNumberCredentials = {
  provider: 'gupshup',
  appId: '07c7c72d-20e3-4ff9-a5a1-000000000001',
  accessToken: 'sk_fakeapptoken0000000000000000001',
  phoneNumberId: '105523045970845',
  businessAccountId: '116676371511027',
};
const own = (name: string) => ({
  data: recordedWebhook(`gupshup/own/${name}`),
});

/**
 * WA-G2: the same provider on an organisation's own Gupshup account. Only the base URL, the paths
 * and how the credential is sent differ; recorded responses only.
 */
describe('WA-G2 GupshupWhatsAppProvider on an own account', () => {
  const config = {
    whatsapp: { graphApiVersion: 'v25.0' },
    gupshup: { baseUrl: PARTNER, selfServeBaseUrl: SELF },
  } as never;
  const meta = new MetaWhatsAppProvider(config);
  const provider = new GupshupWhatsAppProvider(config, meta);

  beforeEach(() => jest.resetAllMocks());

  it('sends Meta-format JSON to the self-serve v3 endpoint with the apikey header', async () => {
    mockedAxios.post.mockResolvedValueOnce(own('send-v3'));
    const creds = ownCreds(1);
    const sent = await provider.sendText('919876543210', 'Hello', creds);
    expect(sent.providerMessageId).toBe('3de985af-d06e-41e1-acaf-c379b429668a');
    const [url, body, cfg] = mockedAxios.post.mock.calls[0];
    expect(url).toBe(`${SELF}/wa/app/${creds.appId}/v3/msg`);
    expect(body).toMatchObject({
      messaging_product: 'whatsapp',
      to: '919876543210',
      type: 'text',
      text: { body: 'Hello' },
    });
    expect(cfg?.headers).toMatchObject({ apikey: creds.accessToken });
    expect(cfg?.headers).not.toHaveProperty('Authorization');
  });

  it("a Customer Secret number sends today's token as Bearer", async () => {
    mockedAxios.post.mockResolvedValueOnce(own('send-v3'));
    const creds = ownCreds(1, 'bearer');
    await provider.sendText('919876543210', 'Hello', creds);
    expect(mockedAxios.post.mock.calls[0][2]?.headers).toMatchObject({
      Authorization: `Bearer ${creds.accessToken}`,
    });
  });

  it("accepts Gupshup's own messageId when the answer isn't Meta's shape", async () => {
    mockedAxios.post.mockResolvedValueOnce({
      data: { status: 'submitted', messageId: 'gs-1' },
    });
    await expect(
      provider.sendText('919876543210', 'Hi', ownCreds(1)),
    ).resolves.toEqual({ providerMessageId: 'gs-1' });
  });

  it('three numbers on one client account each send with their own app and key', async () => {
    mockedAxios.post.mockResolvedValue(own('send-v3'));
    for (const n of [1, 2, 3]) {
      await provider.sendText('919876543210', `to ${n}`, ownCreds(n));
    }
    const calls = mockedAxios.post.mock.calls.map(([url, , cfg]) => [
      url,
      (cfg?.headers as Record<string, string>).apikey,
    ]);
    expect(calls).toEqual(
      [1, 2, 3].map((n) => [
        `${SELF}/wa/app/${ownCreds(n).appId}/v3/msg`,
        ownCreds(n).accessToken,
      ]),
    );
  });

  it("an own account's failed send never carries the key in its error", async () => {
    const creds = ownCreds(1);
    mockedAxios.post.mockRejectedValueOnce(
      Object.assign(new Error('Request failed with status code 401'), {
        response: {
          status: 401,
          data: { status: 'error', message: `bad ${creds.accessToken}` },
        },
      }),
    );
    const error = await provider.sendText('91', 'x', creds).catch((e) => e);
    expect(error.response.status).toBe(401);
    expect(error.message).not.toContain(creds.accessToken);
  });

  it("lists the client's own templates from the self-serve list, pages from 0", async () => {
    mockedAxios.get.mockResolvedValueOnce(own('template-list'));
    const creds = ownCreds(1);
    const templates = await provider.listTemplates(creds);
    expect(templates.map((t) => (t as { name: string }).name)).toEqual([
      'appointment_confirmation',
      'new_clinic',
    ]);
    expect(mockedAxios.get.mock.calls[0][0]).toBe(
      `${SELF}/wa/app/${creds.appId}/template`,
    );
    expect(mockedAxios.get.mock.calls[0][1]?.params).toMatchObject({
      pageNo: 0,
    });
  });

  it('never makes or changes templates, or uploads files, on an own account', async () => {
    await expect(provider.createTemplate({}, ownCreds(1))).rejects.toThrow(
      /own Gupshup account/,
    );
    await expect(provider.editTemplate('t', {}, ownCreds(1))).rejects.toThrow(
      /own Gupshup account/,
    );
    await expect(
      provider.uploadMedia(
        { data: Buffer.from('x'), mimeType: 'image/png' },
        ownCreds(1),
      ),
    ).rejects.toThrow(/no file upload/);
    expect(mockedAxios.post).not.toHaveBeenCalled();
    expect(mockedAxios.put).not.toHaveBeenCalled();
  });

  it("downloads a voice note from the event's Gupshup URL with the number's own key", async () => {
    mockedAxios.get.mockResolvedValueOnce({
      data: Buffer.from('OggS'),
      headers: { 'content-type': 'audio/ogg; codecs=opus' },
    });
    const creds = ownCreds(2);
    const file = await provider.downloadMedia(
      'media-1',
      creds,
      undefined,
      'https://filemanager.gupshup.io/wa/abc/voice.ogg',
    );
    expect(file.mimeType).toBe('audio/ogg');
    expect(mockedAxios.get.mock.calls[0][0]).toBe(
      'https://filemanager.gupshup.io/wa/abc/voice.ogg',
    );
    expect(mockedAxios.get.mock.calls[0][1]?.headers).toEqual({
      apikey: creds.accessToken,
    });
  });

  it('the admin check reads the number from the self-serve profile', async () => {
    mockedAxios.get.mockResolvedValueOnce(own('business-profile'));
    await expect(provider.checkConnection(ownCreds(1))).resolves.toMatchObject({
      ok: true,
      phoneNumber: {
        displayPhoneNumber: '917835039205',
        verifiedName: 'Sukoon Clinic',
      },
    });
  });

  it("Ally's partner route is unchanged: partner URL and app token", async () => {
    mockedAxios.post.mockResolvedValueOnce({
      data: { messages: [{ id: 'gs-p' }] },
    });
    await provider.sendText('919876543210', 'Hi', partnerCreds);
    const [url, , cfg] = mockedAxios.post.mock.calls[0];
    expect(url).toBe(`${PARTNER}/partner/app/${partnerCreds.appId}/v3/message`);
    expect(cfg?.headers).toMatchObject({
      Authorization: partnerCreds.accessToken,
    });
    expect(cfg?.headers).not.toHaveProperty('apikey');
  });

  it('the router sends an own-account number to this provider, and Meta numbers to Meta', () => {
    const router = new WhatsAppProviderRouter(meta, provider);
    expect(router.for(ownCreds(1))).toBe(provider);
    expect(router.for(partnerCreds)).toBe(provider);
    expect(router.for({ phoneNumberId: '1', accessToken: 'EAA' })).toBe(meta);
  });

  it.each(['text', 'voice-note', 'image', 'button-tap'])(
    "reads an own number's v3 %s like the partner route's",
    (fixture) => {
      const body = normaliseGupshupBody(recordedWebhook(`gupshup/${fixture}`));
      const parsed = provider.parseInbound(body);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].phoneNumberId).toBe('105523045970845');
    },
  );
});
