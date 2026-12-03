import { Request, Response } from 'express';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { WhatsAppWebhookController } from '../whatsapp-webhook.controller';
import { MetaWhatsAppProvider } from '../../provider/meta-whatsapp.provider';
import {
  GUPSHUP_SECRET_HEADER,
  GupshupWhatsAppProvider,
} from '../../provider/gupshup-whatsapp.provider';
import { InboundWhatsAppMessage } from '../../type/whatsapp-provider.interface';

const APP = '07c7c72d-20e3-4ff9-a5a1-000000000001';
const KEY = 'gupshupWebhookKey0000000001';
const SECRET = 'per-number-secret';
const PHONE_ID = '105523045970845';
const GS_ID = '7daeb742-f2dc-4c09-90e0-d879d20f7b98';

const gs = (name: string) => recordedWebhook(`gupshup/${name}`);

/** A response that records its status. */
interface FakeResponse {
  statusCode: number;
  status: jest.Mock;
  send: jest.Mock;
  type: jest.Mock;
}
function response(): FakeResponse {
  const res: FakeResponse = {
    statusCode: 0,
    status: jest.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    send: jest.fn(() => res),
    type: jest.fn(() => res),
  };
  return res;
}

const request = (body: unknown, secret: string | null = SECRET) =>
  ({
    body,
    headers: secret === null ? {} : { [GUPSHUP_SECRET_HEADER]: secret },
  }) as unknown as Request;

/** Let the after-the-response work (`void …`) run. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

/**
 * WA-G §3: a Gupshup number's webhook, on recorded v3 events. The same queue and recorders as the
 * Meta routes, after the secret header and the app are checked.
 */
describe('WA-G Gupshup webhook route', () => {
  const config = {
    whatsapp: {},
    gupshup: { baseUrl: 'https://partner.gupshup.io' },
  } as never;
  const meta = new MetaWhatsAppProvider(config);
  const gupshup = new GupshupWhatsAppProvider(config, meta);
  let enqueued: InboundWhatsAppMessage[];
  let numberRow: Record<string, unknown> | null;
  let setupRow: Record<string, unknown> | null;
  let deps: Record<string, Record<string, jest.Mock>>;
  let controller: WhatsAppWebhookController;

  beforeEach(() => {
    enqueued = [];
    numberRow = {
      id: 'num-1',
      provider: 'gupshup',
      phoneNumberId: PHONE_ID,
      gupshupAppId: APP,
    };
    setupRow = null;
    deps = {
      producer: { enqueue: jest.fn(async (m) => void enqueued.push(m)) },
      numbers: {
        findByWebhookKey: jest.fn(async () => numberRow),
        webhookSecretFor: jest.fn(async () => SECRET),
        appSecretFor: jest.fn(async () => undefined),
        resolveForSharedWebhook: jest.fn(),
      },
      pricing: { recordStatuses: jest.fn(async () => undefined) },
      statuses: { record: jest.fn(async () => undefined) },
      templates: { recordStatusUpdates: jest.fn(async () => undefined) },
      campaigns: { recordQuality: jest.fn(async () => undefined) },
      setups: {
        findByWebhookKey: jest.fn(async () => setupRow),
        secretFor: jest.fn(async () => SECRET),
        recordGupshupEvents: jest.fn(async () => undefined),
        connectFromMessage: jest.fn(async () => 'num-new'),
      },
    };
    controller = new WhatsAppWebhookController(
      meta,
      deps.producer as never,
      deps.numbers as never,
      deps.pricing as never,
      deps.statuses as never,
      deps.templates as never,
      deps.campaigns as never,
      gupshup,
      deps.setups as never,
    );
  });

  const post = async (
    body: unknown,
    secret: string | null = SECRET,
    key = KEY,
  ) => {
    const res = response();
    await controller.receiveGupshup(
      key,
      request(body, secret),
      res as unknown as Response,
    );
    await settle();
    return res;
  };

  describe('authentication', () => {
    it('refuses a missing or wrong secret header with 403, before reading the body', async () => {
      expect((await post(gs('text'), null)).statusCode).toBe(403);
      expect((await post(gs('text'), 'not-the-secret')).statusCode).toBe(403);
      expect(enqueued).toEqual([]);
      expect(deps.statuses.record).not.toHaveBeenCalled();
      expect(deps.setups.recordGupshupEvents).not.toHaveBeenCalled();
    });

    it('refuses an unknown key', async () => {
      numberRow = null;
      expect(
        (await post(gs('text'), SECRET, 'unknownWebhookKey000000')).statusCode,
      ).toBe(403);
    });

    it("refuses a Meta number's key: its webhook has no Gupshup secret", async () => {
      numberRow = { ...numberRow, provider: 'meta' };
      expect((await post(gs('text'))).statusCode).toBe(403);
      expect(deps.numbers.webhookSecretFor).not.toHaveBeenCalled();
    });

    it('refuses a Gupshup number whose secret was wiped (disconnected)', async () => {
      deps.numbers.webhookSecretFor.mockResolvedValueOnce(undefined);
      expect((await post(gs('text'), '')).statusCode).toBe(403);
    });

    it('answers but ignores an authenticated callback about another app', async () => {
      const body = { ...gs('text'), gs_app_id: 'some-other-app' };
      expect((await post(body)).statusCode).toBe(200);
      expect(enqueued).toEqual([]);
      expect(deps.statuses.record).not.toHaveBeenCalled();
    });
  });

  describe('messages go through the same inbound path as Meta', () => {
    it.each([
      ['text', 'text'],
      ['a voice note', 'voice-note'],
      ['an image', 'image'],
      ['a button tap', 'button-tap'],
    ])(
      '%s is enqueued once, as the Gupshup parser reads it',
      async (_n, name) => {
        const res = await post(gs(name));
        expect(res.statusCode).toBe(200);
        expect(enqueued).toHaveLength(1);
        expect(enqueued[0]).toEqual(gupshup.parseInbound(gs(name))[0]);
        expect(enqueued[0].phoneNumberId).toBe(PHONE_ID);
      },
    );

    it('a voice note reads as a Meta voice note does, plus its file URL', async () => {
      await post(gs('voice-note'));
      const [metaVoice] = meta.parseInbound(recordedWebhook('voice-note-hi'));
      const { media, phoneNumberId: _a, ...rest } = enqueued[0];
      const { media: metaMedia, phoneNumberId: _b, ...metaRest } = metaVoice;
      void _a;
      void _b;
      expect(rest).toEqual(metaRest);
      expect(media).toMatchObject({ ...metaMedia, url: expect.any(String) });
    });

    it('a button tap carries its action token, like a Meta tap (BT1)', async () => {
      await post(gs('button-tap'));
      expect(enqueued[0]).toMatchObject({
        actionId: 'act:3f1c2b9e',
        text: 'Yes, cancel it',
        isUnsupportedMedia: false,
      });
    });

    it('a message to another number on the same app is not answered', async () => {
      const body = gs('text');
      body.entry[0].changes[0].value.metadata.phone_number_id = '999';
      await post(body);
      expect(enqueued).toEqual([]);
    });
  });

  describe('statuses reach the existing recorders under our id', () => {
    it.each([
      'status-sent',
      'status-delivered',
      'status-read',
      'status-failed',
      'status-failed-internal',
    ])('%s', async (name) => {
      const res = await post(gs(name));
      expect(res.statusCode).toBe(200);
      const [statusBody] = deps.statuses.record.mock.calls[0] as [any];
      const s = statusBody.entry[0].changes[0].value.statuses[0];
      expect(s.id).toBe(
        name === 'status-failed-internal'
          ? 'ad6b9f16-33ce-4405-9abd-5f90f88195c8'
          : GS_ID,
      );
      // The same normalised body for every recorder.
      expect(deps.pricing.recordStatuses).toHaveBeenCalledWith(statusBody);
      expect(deps.templates.recordStatusUpdates).toHaveBeenCalledWith(
        statusBody,
      );
      expect(deps.campaigns.recordQuality).toHaveBeenCalledWith(statusBody);
      expect(enqueued).toEqual([]);
    });

    it("Gupshup's own checks are acknowledged and do nothing", async () => {
      for (const name of ['set-callback', 'platform-event', 'billing-event']) {
        const res = await post(gs(name));
        expect(res.statusCode).toBe(200);
      }
      expect(enqueued).toEqual([]);
      for (const [body] of deps.statuses.record.mock.calls as [any][]) {
        expect(body.entry.flatMap((e: any) => e.changes)).toEqual(
          expect.not.arrayContaining([
            expect.objectContaining({ field: 'platform-event' }),
            expect.objectContaining({ field: 'billing-event' }),
          ]),
        );
      }
    });

    it('account and template events go to the setup, by app', async () => {
      await post(gs('account-live'));
      expect(deps.setups.recordGupshupEvents).toHaveBeenCalledWith(
        APP,
        gs('account-live'),
      );
    });
  });

  describe('a setup still waiting for its number', () => {
    beforeEach(() => {
      numberRow = null;
      setupRow = {
        id: 'setup-1',
        gupshup_app_id: APP,
        webhook_key: KEY,
      };
    });

    it('its events reach the checklist, with its own secret', async () => {
      expect((await post(gs('display-name-approved'))).statusCode).toBe(200);
      expect(deps.setups.secretFor).toHaveBeenCalledWith(setupRow);
      expect(deps.setups.recordGupshupEvents).toHaveBeenCalledWith(
        APP,
        gs('display-name-approved'),
      );
      // No number yet: nothing for the number's recorders.
      expect(deps.statuses.record).not.toHaveBeenCalled();
    });

    it('the first message connects the number, then is answered', async () => {
      await post(gs('text'));
      expect(deps.setups.connectFromMessage).toHaveBeenCalledWith(setupRow, {
        kind: 'number',
        phoneNumberId: PHONE_ID,
        displayPhoneNumber: '917835039205',
        wabaId: '116676371511027',
      });
      expect(enqueued).toHaveLength(1);
    });

    it('a status alone connects nothing', async () => {
      await post(gs('status-sent'));
      expect(deps.setups.connectFromMessage).not.toHaveBeenCalled();
      expect(enqueued).toEqual([]);
    });

    it('a wrong secret is refused for a setup too', async () => {
      expect((await post(gs('text'), 'nope')).statusCode).toBe(403);
      expect(deps.setups.connectFromMessage).not.toHaveBeenCalled();
    });
  });
});
