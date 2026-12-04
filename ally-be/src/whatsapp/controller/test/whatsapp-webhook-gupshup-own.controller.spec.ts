import { Request, Response } from 'express';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { WhatsAppWebhookController } from '../whatsapp-webhook.controller';
import { MetaWhatsAppProvider } from '../../provider/meta-whatsapp.provider';
import {
  GUPSHUP_SECRET_HEADER,
  GupshupWhatsAppProvider,
} from '../../provider/gupshup-whatsapp.provider';
import { InboundWhatsAppMessage } from '../../type/whatsapp-provider.interface';

// The recorded v3 events name this app and number (the same shape for an own account).
const APP = '07c7c72d-20e3-4ff9-a5a1-000000000001';
const KEY = 'ownGupshupWebhookKey00000001';
const SECRET = 'per-number-secret';
const PHONE_ID = '105523045970845';

const gs = (name: string) => recordedWebhook(`gupshup/${name}`);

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
const request = (body: unknown, secret: string | null) =>
  ({
    body,
    headers: secret === null ? {} : { [GUPSHUP_SECRET_HEADER]: secret },
  }) as unknown as Request;
const settle = () => new Promise((resolve) => setImmediate(resolve));

/**
 * WA-G2: a number on the organisation's own Gupshup account, on recorded v3 events. The URL's
 * key is its secret (Gupshup may send no header); a wrong header is refused, and once the right
 * one has come it is required. Same queue and recorders as the partner route, except the
 * WhatsApp fee: their own wallet pays.
 */
describe('WA-G2 Gupshup webhook route, own account', () => {
  const config = { whatsapp: {}, gupshup: {} } as never;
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
      id: 'num-own',
      provider: 'gupshup_own',
      phoneNumberId: PHONE_ID,
      gupshupAppId: APP,
      webhookHeaderSeenAt: null,
    };
    setupRow = null;
    deps = {
      producer: { enqueue: jest.fn(async (m) => void enqueued.push(m)) },
      numbers: {
        findByWebhookKey: jest.fn(async () => numberRow),
        webhookSecretFor: jest.fn(async () => SECRET),
        markWebhookHeaderSeen: jest.fn(async () => undefined),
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
    secret: string | null = null,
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
    it('the URL key alone is enough while Gupshup sends no header', async () => {
      expect((await post(gs('text'))).statusCode).toBe(200);
      expect(enqueued).toHaveLength(1);
      expect(deps.numbers.markWebhookHeaderSeen).not.toHaveBeenCalled();
    });

    it('a wrong header is refused, with nothing read', async () => {
      expect((await post(gs('text'), 'not-the-secret')).statusCode).toBe(403);
      expect(enqueued).toEqual([]);
      expect(deps.statuses.record).not.toHaveBeenCalled();
    });

    it('the right header is accepted and remembered', async () => {
      expect((await post(gs('text'), SECRET)).statusCode).toBe(200);
      expect(deps.numbers.markWebhookHeaderSeen).toHaveBeenCalledWith(
        'num-own',
      );
    });

    it('once the header has come, it is required', async () => {
      numberRow = { ...numberRow, webhookHeaderSeenAt: new Date() };
      expect((await post(gs('text'))).statusCode).toBe(403);
      expect((await post(gs('text'), SECRET)).statusCode).toBe(200);
    });

    it('an unknown key is refused', async () => {
      numberRow = null;
      expect(
        (await post(gs('text'), null, 'unknownWebhookKey0000000')).statusCode,
      ).toBe(403);
    });

    it('a callback that names no app is acknowledged and ignored', async () => {
      const body = gs('text');
      delete body.gs_app_id;
      expect((await post(body)).statusCode).toBe(200);
      expect(enqueued).toEqual([]);
      expect(deps.statuses.record).not.toHaveBeenCalled();
    });

    it("another app's callback is acknowledged and ignored", async () => {
      const body = {
        ...gs('text'),
        gs_app_id: '07c7c72d-20e3-4ff9-a5a1-0000000000ff',
      };
      expect((await post(body)).statusCode).toBe(200);
      expect(enqueued).toEqual([]);
    });

    it("a message to another phone number id on the right app isn't answered", async () => {
      numberRow = { ...numberRow, phoneNumberId: '999999999999999' };
      expect((await post(gs('text'))).statusCode).toBe(200);
      expect(enqueued).toEqual([]);
    });
  });

  describe('the same results as Meta and the partner route', () => {
    it.each([
      ['text', null],
      ['voice-note', 'audio'],
      ['image', 'image'],
      ['button-tap', null],
    ])('a %s is queued for the assistant', async (fixture, mediaKind) => {
      await post(gs(fixture));
      expect(enqueued).toHaveLength(1);
      expect(enqueued[0].phoneNumberId).toBe(PHONE_ID);
      if (mediaKind) {
        expect(enqueued[0].media?.kind).toBe(mediaKind);
        // Gupshup's file-manager URL, for the number's own key to download.
        expect(enqueued[0].media).toHaveProperty('url');
      } else {
        expect(enqueued[0].text.trim()).not.toBe('');
      }
    });

    it.each([
      'status-sent',
      'status-delivered',
      'status-read',
      'status-failed',
    ])(
      "a %s is recorded on Gupshup's id, and no WhatsApp fee is recorded",
      async (fixture) => {
        await post(gs(fixture));
        expect(deps.statuses.record).toHaveBeenCalledTimes(1);
        const body = deps.statuses.record.mock.calls[0][0];
        const status = body.entry[0].changes[0].value.statuses[0];
        expect(status.id).toBe(
          gs(fixture).entry[0].changes[0].value.statuses[0].gs_id,
        );
        // Their own Gupshup wallet pays: Ally records no WhatsApp fee for this number.
        expect(deps.pricing.recordStatuses).not.toHaveBeenCalled();
      },
    );

    it('a failed send carries its error to the recorder', async () => {
      await post(gs('status-failed'));
      const status =
        deps.statuses.record.mock.calls[0][0].entry[0].changes[0].value
          .statuses[0];
      expect(status).toMatchObject({
        status: 'failed',
        errors: [{ code: 131047 }],
      });
    });

    it("the partner route still records Meta's fee (unchanged)", async () => {
      numberRow = { ...numberRow, provider: 'gupshup' };
      await post(gs('status-sent'), SECRET);
      expect(deps.pricing.recordStatuses).toHaveBeenCalledTimes(1);
    });
  });

  describe('a setup waiting for its first message', () => {
    beforeEach(() => {
      numberRow = null;
      setupRow = { id: 'setup-1', route: 'gupshup_own', gupshup_app_id: APP };
    });

    it('connects the number from the first message, without a header', async () => {
      expect((await post(gs('text'))).statusCode).toBe(200);
      expect(deps.setups.connectFromMessage).toHaveBeenCalledWith(
        setupRow,
        expect.objectContaining({ phoneNumberId: PHONE_ID }),
      );
      expect(enqueued).toHaveLength(1);
    });

    it("a partner setup's webhook still requires the header", async () => {
      setupRow = { ...setupRow, route: 'gupshup' };
      expect((await post(gs('text'))).statusCode).toBe(403);
    });
  });
});
