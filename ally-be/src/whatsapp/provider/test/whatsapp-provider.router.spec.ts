import { Request } from 'express';
import { WhatsAppProviderRouter } from '../whatsapp-provider.router';
import { MetaWhatsAppProvider } from '../meta-whatsapp.provider';
import { GupshupWhatsAppProvider } from '../gupshup-whatsapp.provider';
import { WaNumberCredentials } from '../../type/whatsapp-provider.interface';

/**
 * WA-G: the router is what `WHATSAPP_PROVIDER` gives every caller. A Meta number (and the env
 * platform number, which has no credentials or none naming a provider) must reach
 * `MetaWhatsAppProvider` with exactly the arguments the caller gave, and get exactly its answer;
 * Gupshup must never be touched. Every method of the interface is walked.
 */

const RESULT = Symbol('meta result');

type Call = { method: string; args: unknown[]; credsAt: number | null };

/** Every provider method, with arguments a caller would pass and where the credentials sit. */
const metaCreds: WaNumberCredentials = {
  phoneNumberId: '106540352242922',
  accessToken: 'EAA-test',
  businessAccountId: '102290129340398',
};
const explicitMeta: WaNumberCredentials = { ...metaCreds, provider: 'meta' };
const gupshupCreds: WaNumberCredentials = {
  phoneNumberId: '105523045970845',
  accessToken: 'sk_test',
  businessAccountId: '116676371511027',
  provider: 'gupshup',
  appId: 'app-1',
};

function calls(creds: WaNumberCredentials | undefined): Call[] {
  const media = {
    kind: 'document' as const,
    link: 'https://files.example/a.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 10,
  };
  const interactive = {
    type: 'button' as const,
    body: 'Pick one',
    buttons: [{ id: 'a', title: 'A' }],
  };
  const template = {
    name: 'appointment_reminder',
    language: 'en',
    components: [],
  };
  return [
    { method: 'sendText', args: ['919876543210', 'Hello', creds], credsAt: 2 },
    {
      method: 'sendInteractive',
      args: ['919876543210', interactive, creds],
      credsAt: 2,
    },
    { method: 'sendMedia', args: ['919876543210', media, creds], credsAt: 2 },
    { method: 'downloadMedia', args: ['1003383421387256', creds], credsAt: 1 },
    {
      method: 'downloadMedia',
      args: ['1003383421387256', creds, 1000],
      credsAt: 1,
    },
    { method: 'showTypingIndicator', args: ['wamid.x', creds], credsAt: 1 },
    { method: 'checkConnection', args: [creds], credsAt: 0 },
    { method: 'registerPhoneNumber', args: ['123456', creds], credsAt: 1 },
    { method: 'subscribeApp', args: [creds], credsAt: 0 },
    {
      method: 'sendTemplate',
      args: ['919876543210', template, creds],
      credsAt: 2,
    },
    { method: 'listTemplates', args: [creds], credsAt: 0 },
    { method: 'createTemplate', args: [{ name: 't' }, creds], credsAt: 1 },
    {
      method: 'editTemplate',
      args: ['1100458124470144', { category: 'UTILITY' }, creds],
      credsAt: 2,
    },
  ].map((c) =>
    // A call with no credentials is how the env platform number is used: drop the argument.
    creds === undefined
      ? { ...c, args: c.args.slice(0, c.credsAt ?? c.args.length) }
      : c,
  );
}

const METHODS = [
  'sendText',
  'sendInteractive',
  'sendMedia',
  'downloadMedia',
  'uploadMedia',
  'showTypingIndicator',
  'checkConnection',
  'registerPhoneNumber',
  'subscribeApp',
  'sendTemplate',
  'listTemplates',
  'createTemplate',
  'editTemplate',
  'verifyWebhookChallenge',
  'verifyRequest',
  'parseInbound',
] as const;

function mockProvider(
  name: string,
): Record<string, jest.Mock> & { name: string } {
  const out: Record<string, jest.Mock> & { name: string } = { name } as never;
  for (const m of METHODS) {
    out[m] = jest.fn(() =>
      ['verifyWebhookChallenge', 'verifyRequest', 'parseInbound'].includes(m)
        ? RESULT
        : Promise.resolve(RESULT),
    );
  }
  return out;
}

describe('WA-G WhatsAppProviderRouter', () => {
  let meta: ReturnType<typeof mockProvider>;
  let gupshup: ReturnType<typeof mockProvider>;
  let router: WhatsAppProviderRouter;

  beforeEach(() => {
    meta = mockProvider('meta');
    gupshup = mockProvider('gupshup');
    router = new WhatsAppProviderRouter(
      meta as unknown as MetaWhatsAppProvider,
      gupshup as unknown as GupshupWhatsAppProvider,
    );
  });

  describe.each([
    ['the env platform number (no credentials)', undefined],
    ['a Meta number (credentials without a provider)', metaCreds],
    ["a number saying 'meta'", explicitMeta],
  ])('%s', (_label, creds) => {
    it.each(calls(creds).map((c) => [c.method, c] as const))(
      '%s goes to Meta with the same arguments and answer',
      async (_m, call) => {
        const result = await (
          router as unknown as Record<string, (...a: unknown[]) => unknown>
        )[call.method](...call.args);
        // showTypingIndicator answers nothing by contract; every other call is Meta's answer.
        if (call.method !== 'showTypingIndicator') expect(result).toBe(RESULT);
        expect(meta[call.method]).toHaveBeenCalledTimes(1);
        expect(meta[call.method].mock.calls[0]).toEqual(call.args);
        // Not even an undefined argument appended: Meta sees the call it always saw.
        expect(meta[call.method].mock.calls[0]).toHaveLength(call.args.length);
        for (const m of METHODS) expect(gupshup[m]).not.toHaveBeenCalled();
      },
    );
  });

  it('keeps the name the admin messages show ("meta")', () => {
    expect(router.name).toBe('meta');
  });

  it('passes the Meta webhook calls (no credentials) to Meta', () => {
    const req = {} as Request;
    expect(router.verifyWebhookChallenge({ a: 1 }, 'tok')).toBe(RESULT);
    expect(meta.verifyWebhookChallenge).toHaveBeenCalledWith({ a: 1 }, 'tok');
    expect(router.verifyRequest(req, 'secret')).toBe(RESULT);
    expect(meta.verifyRequest).toHaveBeenCalledWith(req, 'secret');
    expect(router.parseInbound({ entry: [] })).toBe(RESULT);
    expect(meta.parseInbound).toHaveBeenCalledWith({ entry: [] });
    for (const m of METHODS) expect(gupshup[m]).not.toHaveBeenCalled();
  });

  it.each(calls(gupshupCreds).map((c) => [c.method, c] as const))(
    'a Gupshup number: %s goes to Gupshup, never Meta',
    async (_m, call) => {
      await (router as unknown as Record<string, (...a: unknown[]) => unknown>)[
        call.method
      ](...call.args);
      expect(gupshup[call.method]).toHaveBeenCalledWith(...call.args);
      expect(meta[call.method]).not.toHaveBeenCalled();
    },
  );

  it('a provider without a method rejects (never throws synchronously)', async () => {
    delete (gupshup as Record<string, unknown>).registerPhoneNumber;
    const pending = router.registerPhoneNumber('123456', gupshupCreds);
    await expect(pending).rejects.toThrow(/gupshup can't do this/);
  });

  it("a provider without a typing indicator shows none, and doesn't fail", async () => {
    delete (gupshup as Record<string, unknown>).showTypingIndicator;
    await expect(
      router.showTypingIndicator('wamid.x', gupshupCreds),
    ).resolves.toBeUndefined();
  });
});
