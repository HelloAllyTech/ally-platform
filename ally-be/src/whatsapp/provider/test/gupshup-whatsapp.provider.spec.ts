import axios from 'axios';
import { Request } from 'express';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { classifyFailure } from '../../outbound/send/send-rules';
import {
  toMetaComponents,
  toMetaCreate,
} from '../../outbound/templates/meta-template';
import { GupshupError } from '../gupshup-error';
import {
  GUPSHUP_SECRET_HEADER,
  GupshupWhatsAppProvider,
} from '../gupshup-whatsapp.provider';
import { MetaWhatsAppProvider } from '../meta-whatsapp.provider';
import {
  WaNumberCredentials,
  WhatsAppInteractive,
  WhatsAppMedia,
} from '../../type/whatsapp-provider.interface';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const APP = '07c7c72d-20e3-4ff9-a5a1-000000000001';
const TOKEN = 'sk_fakeapptoken0000000000000000001';
const BASE = 'https://partner.gupshup.io';
const creds: WaNumberCredentials = {
  provider: 'gupshup',
  appId: APP,
  accessToken: TOKEN,
  phoneNumberId: '105523045970845',
  businessAccountId: '116676371511027',
};
const metaCreds: WaNumberCredentials = {
  phoneNumberId: '106540352242922',
  accessToken: 'EAA-test',
  businessAccountId: '102290129340398',
};

const gupshupRecorded = (name: string) => recordedWebhook(`gupshup/${name}`);

/** An axios error as axios throws it: an HTTP answer, or none at all (a timeout). */
const httpError = (status: number, data: unknown) =>
  Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data },
  });
const timeout = () =>
  Object.assign(new Error('timeout of 15000ms exceeded'), {
    code: 'ECONNABORTED',
  });

describe('WA-G GupshupWhatsAppProvider', () => {
  const config = {
    whatsapp: { graphApiVersion: 'v25.0' },
    gupshup: { baseUrl: BASE },
  } as never;
  const meta = new MetaWhatsAppProvider(config);
  const provider = new GupshupWhatsAppProvider(config, meta);

  beforeEach(() => {
    jest.resetAllMocks();
    mockedAxios.post.mockResolvedValue({
      data: gupshupRecorded('partner/send'),
    });
  });

  describe('sends (v3 passthrough), the same JSON Meta gets', () => {
    const media: WhatsAppMedia = {
      kind: 'document',
      link: 'https://files.example/a.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1000,
      caption: 'Your plan',
      filename: 'plan.pdf',
    };
    const interactive: WhatsAppInteractive = {
      type: 'button',
      body: 'Cancel your visit on Tue?',
      buttons: [
        { id: 'act:1', title: 'Yes, cancel it' },
        { id: 'act:2', title: 'No, keep it' },
      ],
    };
    const template = {
      name: 'appointment_reminder',
      language: 'en',
      components: [
        { type: 'body', parameters: [{ type: 'text', text: 'Asha' }] },
      ],
    };
    const sends: [
      string,
      (
        p: MetaWhatsAppProvider | GupshupWhatsAppProvider,
        c: WaNumberCredentials,
      ) => Promise<unknown>,
    ][] = [
      ['text', (p, c) => p.sendText('919876543210', 'Hello', c)],
      [
        'interactive',
        (p, c) => p.sendInteractive('919876543210', interactive, c),
      ],
      ['media', (p, c) => p.sendMedia('919876543210', media, c)],
      ['template', (p, c) => p.sendTemplate('919876543210', template, c)],
      [
        'text to a business-scoped ID',
        (p, c) => p.sendText('IN.461449821882001', 'Hi', c),
      ],
    ];

    it.each(sends)(
      '%s: posted to the app, body identical to Meta',
      async (_n, send) => {
        mockedAxios.post.mockResolvedValueOnce({
          data: { messages: [{ id: 'wamid.m' }] },
        });
        await send(meta, metaCreds);
        const metaBody = mockedAxios.post.mock.calls[0][1];

        const result = await send(provider, creds);
        const [url, body, options] = mockedAxios.post.mock.calls[1];
        expect(url).toBe(`${BASE}/partner/app/${APP}/v3/message`);
        expect(JSON.stringify(body)).toBe(JSON.stringify(metaBody));
        expect(options?.headers).toMatchObject({
          Authorization: TOKEN,
          'Content-Type': 'application/json',
        });
        expect(options?.timeout).toBe(15_000);
        // Gupshup's own message id: the statuses carry it as gs_id.
        expect(result).toEqual({
          providerMessageId: '7daeb742-f2dc-4c09-90e0-d879d20f7b98',
        });
      },
    );

    it('checks the limits before sending, as Meta does', async () => {
      await expect(
        provider.sendMedia('919876543210', { ...media, sizeBytes: 0 }, creds),
      ).rejects.toThrow(/outside WhatsApp limits/);
      await expect(
        provider.sendInteractive(
          '919876543210',
          { ...interactive, buttons: [] } as WhatsAppInteractive,
          creds,
        ),
      ).rejects.toThrow(/outside WhatsApp limits/);
      expect(mockedAxios.post).not.toHaveBeenCalled();
    });

    it('refuses a number without an app or token, without calling Gupshup', async () => {
      await expect(
        provider.sendText('91', 'x', { ...creds, appId: undefined }),
      ).rejects.toThrow(/not connected through Gupshup/);
      expect(mockedAxios.post).not.toHaveBeenCalled();
    });

    it('an accepted send with no id is an error (uncertain, never re-sent)', async () => {
      mockedAxios.post.mockResolvedValueOnce({ data: { messages: [] } });
      const error = await provider.sendText('91', 'x', creds).catch((e) => e);
      expect(error.message).toMatch(/returned no message id/);
      expect(classifyFailure(error)).toBe('uncertain');
    });
  });

  describe("failures keep WA-B's rules", () => {
    it('a timeout has no answer: uncertain, never retried', async () => {
      mockedAxios.post.mockRejectedValueOnce(timeout());
      const error = await provider.sendText('91', 'x', creds).catch((e) => e);
      expect(error).toBeInstanceOf(GupshupError);
      expect(error.response).toBeUndefined();
      expect(classifyFailure(error)).toBe('uncertain');
    });

    it.each([
      [500, 'retry'],
      [503, 'retry'],
      [429, 'retry'],
      [400, 'failed'],
      [401, 'failed'],
    ])('HTTP %i reads as %s', async (status, verdict) => {
      mockedAxios.post.mockRejectedValueOnce(
        httpError(status, { status: 'error', message: 'Invalid App Details' }),
      );
      const error = await provider.sendText('91', 'x', creds).catch((e) => e);
      expect(error.message).toContain(`HTTP ${status}`);
      expect(error.message).toContain('Invalid App Details');
      expect(classifyFailure(error)).toBe(verdict);
    });

    it("never keeps a token in an error's message", async () => {
      mockedAxios.post.mockRejectedValueOnce(
        httpError(401, {
          status: 'error',
          message: `Authentication Failed for ${TOKEN} and eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0.c2ln`,
        }),
      );
      const error = await provider.sendText('91', 'x', creds).catch((e) => e);
      expect(error.message).not.toContain(TOKEN);
      expect(error.message).not.toContain('eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0');
      expect(error.message).toContain('[redacted]');
    });
  });

  describe('webhooks', () => {
    const req = (headers: Record<string, string>) =>
      ({ headers }) as unknown as Request;

    it('accepts only our secret header, in constant time', () => {
      expect(
        provider.verifyRequest(
          req({ [GUPSHUP_SECRET_HEADER]: 's3cret' }),
          's3cret',
        ),
      ).toBe(true);
      expect(
        provider.verifyRequest(
          req({ [GUPSHUP_SECRET_HEADER]: 's3cre' }),
          's3cret',
        ),
      ).toBe(false);
      expect(provider.verifyRequest(req({}), 's3cret')).toBe(false);
      // No secret stored: fail closed.
      expect(
        provider.verifyRequest(req({ [GUPSHUP_SECRET_HEADER]: '' }), undefined),
      ).toBe(false);
      expect(
        provider.verifyRequest(req({ [GUPSHUP_SECRET_HEADER]: 'x' }), ''),
      ).toBe(false);
    });

    it('has no registration handshake', () => {
      expect(provider.verifyWebhookChallenge()).toBeNull();
    });

    it('reads a voice note as Meta does, plus its file-manager URL', () => {
      const [message] = provider.parseInbound(gupshupRecorded('voice-note'));
      const [metaMessage] = meta.parseInbound(recordedWebhook('voice-note-hi'));
      const { media, phoneNumberId, ...rest } = message;
      const { media: metaMedia, phoneNumberId: _p, ...metaRest } = metaMessage;
      void _p;
      expect(rest).toEqual(metaRest);
      expect(phoneNumberId).toBe('105523045970845');
      expect(media).toEqual({
        ...metaMedia,
        url: expect.stringMatching(/^https:\/\/filemanager\.gupshup\.io\//),
      });
    });
  });

  describe('media', () => {
    it("downloads by the event's file-manager URL, with the app token", async () => {
      mockedAxios.get.mockResolvedValueOnce({
        data: Buffer.from('OggS-voice'),
        headers: { 'content-type': 'audio/ogg; codecs=opus' },
      });
      const url = `https://filemanager.gupshup.io/wa/${APP}/wa/media/1?download=false`;
      const file = await provider.downloadMedia('1', creds, 1000, url);
      expect(mockedAxios.get).toHaveBeenCalledWith(
        url,
        expect.objectContaining({
          headers: { Authorization: TOKEN },
          responseType: 'arraybuffer',
          maxContentLength: 1000,
        }),
      );
      expect(file).toEqual({
        data: Buffer.from('OggS-voice'),
        mimeType: 'audio/ogg',
        sizeBytes: 10,
      });
    });

    it.each([
      ['another host', 'https://evil.example/wa/media/1'],
      ['plain http', 'http://filemanager.gupshup.io/wa/media/1'],
      ['a look-alike host', 'https://gupshup.io.evil.example/x'],
      ['no URL', undefined],
    ])("with %s, uses Gupshup's download by id instead", async (_n, url) => {
      mockedAxios.get.mockResolvedValueOnce({
        data: Buffer.from('x'),
        headers: {},
      });
      await provider.downloadMedia('1751740922668458', creds, 1000, url);
      expect(mockedAxios.get.mock.calls[0][0]).toBe(
        `${BASE}/partner/app/${APP}/media/1751740922668458`,
      );
    });

    it('a failed download is an error the caller does not retry', async () => {
      mockedAxios.get.mockRejectedValueOnce(
        httpError(404, { status: 'error', message: 'Invalid Media Id' }),
      );
      await expect(provider.downloadMedia('1', creds)).rejects.toThrow(
        /Invalid Media Id/,
      );
      expect(mockedAxios.get).toHaveBeenCalledTimes(1);
    });

    it('uploads a file and returns its media id', async () => {
      mockedAxios.post.mockResolvedValueOnce({
        data: { mediaId: '1852559851913765', status: 'success' },
      });
      const result = await provider.uploadMedia(
        {
          data: Buffer.from('%PDF-1.7'),
          mimeType: 'application/pdf',
          filename: 'plan.pdf',
        },
        creds,
      );
      const [url, body, options] = mockedAxios.post.mock.calls[0];
      expect(url).toBe(`${BASE}/partner/app/${APP}/media`);
      expect(body).toBeInstanceOf(FormData);
      expect((body as FormData).get('file_type')).toBe('application/pdf');
      expect(((body as FormData).get('file') as File).name).toBe('plan.pdf');
      expect(options?.headers).toEqual({ Authorization: TOKEN });
      expect(result).toEqual({ mediaId: '1852559851913765' });
    });
  });

  describe("templates (Gupshup's template API)", () => {
    const content = {
      name: 'booking_confirmed',
      language: 'en',
      category: 'UTILITY' as const,
      body: 'Hi {{1}}, your booking for {{2}} is confirmed.',
      bodyExamples: ['Asha', 'Tue 2 Dec, 10:00'],
      footer: 'Reply STOP to opt out',
      buttons: ['Confirm', 'Change'],
    };

    it('lists from the paginated endpoint, in Meta shape, with both ids', async () => {
      mockedAxios.get.mockResolvedValueOnce({
        data: gupshupRecorded('partner/template-list-page'),
      });
      const list = await provider.listTemplates(creds);
      expect(mockedAxios.get).toHaveBeenCalledWith(
        `${BASE}/partner/app/${APP}/template/list`,
        expect.objectContaining({
          params: { pageNo: 1, pageSize: 100 },
          headers: { Authorization: TOKEN },
        }),
      );
      // Not the unpaginated list that stops on 14 Dec 2026.
      expect(mockedAxios.get.mock.calls[0][0]).not.toMatch(/\/templates$/);
      expect(list[0]).toEqual({
        id: '1100458124470144',
        provider_template_id: '00b8d1ed-7af6-4734-a7a1-e3062f21d7df',
        name: 'appointment_reminder',
        language: 'en',
        status: 'APPROVED',
        category: 'UTILITY',
        components: [
          { type: 'HEADER', format: 'TEXT', text: 'Reminder' },
          {
            type: 'BODY',
            text: 'Hi {{1}}, a reminder of your visit on {{2}}.',
            example: { body_text: [['Asha', 'Tue 2 Dec, 10:00']] },
          },
          { type: 'FOOTER', text: 'Reply STOP to opt out' },
          {
            type: 'BUTTONS',
            buttons: [
              { type: 'QUICK_REPLY', text: 'Confirm' },
              { type: 'QUICK_REPLY', text: 'Cancel' },
            ],
          },
        ],
      });
      expect(list[1]).toMatchObject({
        name: 'evening_classes',
        status: 'REJECTED',
        rejected_reason: 'Invalid Format',
        provider_template_id: 'e8e837c2-a3a8-4845-958f-ec7febb54aec',
      });
      expect(list[1]).not.toHaveProperty('id');
    });

    it('asks for the next page only while a page comes back full', async () => {
      const full = {
        templates: Array.from({ length: 100 }, (_, i) => ({
          id: `g${i}`,
          elementName: `t${i}`,
          languageCode: 'en',
          status: 'APPROVED',
        })),
      };
      mockedAxios.get
        .mockResolvedValueOnce({ data: full })
        .mockResolvedValueOnce({
          data: gupshupRecorded('partner/template-list-page'),
        });
      const list = await provider.listTemplates(creds);
      expect(list).toHaveLength(102);
      expect(mockedAxios.get).toHaveBeenCalledTimes(2);
      expect(mockedAxios.get.mock.calls[1][1]?.params).toEqual({
        pageNo: 2,
        pageSize: 100,
      });
    });

    it('creates with form fields, keeping Gupshup id and Meta id apart', async () => {
      mockedAxios.post.mockResolvedValueOnce({
        data: gupshupRecorded('partner/template-create'),
      });
      const created = await provider.createTemplate(
        toMetaCreate(content) as unknown as Record<string, unknown>,
        creds,
      );
      const [url, body, options] = mockedAxios.post.mock.calls[0];
      expect(url).toBe(`${BASE}/partner/app/${APP}/templates`);
      expect(options?.headers).toEqual({
        Authorization: TOKEN,
        'Content-Type': 'application/x-www-form-urlencoded',
      });
      expect(Object.fromEntries(body as URLSearchParams)).toEqual({
        elementName: 'booking_confirmed',
        languageCode: 'en',
        category: 'UTILITY',
        templateType: 'TEXT',
        vertical: 'ally',
        content: 'Hi {{1}}, your booking for {{2}} is confirmed.',
        example: 'Hi Asha, your booking for Tue 2 Dec, 10:00 is confirmed.',
        enableSample: 'true',
        footer: 'Reply STOP to opt out',
        buttons: JSON.stringify([
          { type: 'QUICK_REPLY', text: 'Confirm' },
          { type: 'QUICK_REPLY', text: 'Change' },
        ]),
      });
      // Meta has not given an id yet: WA-B matches Meta's status webhook by name and language.
      expect(created).toEqual({
        id: '',
        status: 'PENDING',
        providerTemplateId: '5da48971-6181-4c45-8de0-c786a93328e7',
      });
    });

    it("edits by Gupshup's id with PUT", async () => {
      mockedAxios.put.mockResolvedValueOnce({ data: { status: 'success' } });
      await provider.editTemplate(
        '5da48971-6181-4c45-8de0-c786a93328e7',
        { category: 'UTILITY', components: toMetaComponents(content) },
        creds,
      );
      const [url, body] = mockedAxios.put.mock.calls[0];
      expect(url).toBe(
        `${BASE}/partner/app/${APP}/templates/5da48971-6181-4c45-8de0-c786a93328e7`,
      );
      const form = Object.fromEntries(body as URLSearchParams);
      expect(form).not.toHaveProperty('elementName');
      expect(form).not.toHaveProperty('languageCode');
      expect(form.content).toBe(content.body);
    });
  });

  describe('the admin check', () => {
    it("reads Gupshup's account view", async () => {
      mockedAxios.get.mockResolvedValueOnce({
        data: gupshupRecorded('partner/waba-info'),
      });
      const check = await provider.checkConnection(creds);
      expect(mockedAxios.get.mock.calls[0][0]).toBe(
        `${BASE}/partner/app/${APP}/waba/info`,
      );
      expect(check).toEqual({
        ok: true,
        phoneNumber: {
          displayPhoneNumber: '917835039205',
          verifiedName: 'Sukoon Clinic',
          qualityRating: 'GREEN',
          status: 'CONNECTED',
        },
        subscribedApps: null,
      });
    });

    it('says what went wrong without throwing', async () => {
      mockedAxios.get.mockRejectedValueOnce(
        httpError(400, { status: 'error', message: 'App is not live.' }),
      );
      const check = await provider.checkConnection(creds);
      expect(check.ok).toBe(false);
      expect(check.error).toMatch(/App is not live/);
    });
  });
});
