import { HttpException } from '@nestjs/common';
import { BotPageAccess, BotPageStatus } from 'src/chatbot/enum/bot-page.enum';
import {
  ChatbotAccessMode,
  ChatbotStatus,
} from 'src/chatbot/enum/chatbot.enum';
import { ConversationChannel } from 'src/chatbot/enum/conversation.enum';
import { defaultBotPageSettings } from 'src/chatbot/type/bot-page.type';
import { BotPagePublicService } from 'src/chatbot/bot-page/bot-page-public.service';
import { BotPageRateLimitService } from 'src/chatbot/bot-page/bot-page-rate-limit.service';
import {
  WaSignInService,
  verifyCodeIn,
  WA_SIGN_IN,
} from 'src/chatbot/bot-page/wa-sign-in.service';
import { FakeRedis } from 'src/chatbot/bot-page/test/fake-redis';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../type/whatsapp-settings.type';
import { MetaWhatsAppProvider } from '../../provider/meta-whatsapp.provider';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { WaSignInInboundService } from '../wa-sign-in-inbound.service';
import { WA_SIGN_IN_REFUSED, WA_SIGN_IN_SIGNED_IN } from '../wa-sign-in-copy';

const BOT_ID = 'bot-1';
const VERIFY_NUMBER_ID = '106540352242922';
const ROHAN = '919811112222';

/** The recorded verify message, with this test's code and, optionally, another sender. */
const verifyMessage = (
  code: string,
  from = ROHAN,
  id = `wamid.${code}${from}`,
) => {
  const body = recordedWebhook('wa-sign-in-verify');
  const message = body.entry[0].changes[0].value.messages[0];
  message.text.body = `Verify my number · ${code}`;
  message.from = from;
  message.id = id;
  body.entry[0].changes[0].value.contacts[0].wa_id = from;
  return body;
};

/**
 * WA-C §4 end to end in memory: the chat page asks for a code, a recorded webhook brings the
 * verify message, and the page's next poll is signed in. Every refusal answers the same.
 */
describe('WA-C §4: signing in on the chat page by WhatsApp', () => {
  const settings = defaultBotPageSettings({
    name: 'Sunrise Mind',
    crisisSafetyOn: true,
  });
  const available = {
    page: {
      id: 'page-1',
      chatbotId: BOT_ID,
      slug: 'sunrise',
      publicId: 'k7m2p9qa',
      status: BotPageStatus.ON,
      access: BotPageAccess.INVITE,
      settings,
    },
    chatbot: {
      id: BOT_ID,
      name: 'Sunrise Mind',
      status: ChatbotStatus.LIVE,
      accessMode: ChatbotAccessMode.LISTED,
      persona: {},
      settings: {},
    },
    settings,
    botSettings: { ...DEFAULT_WHATSAPP_SETTINGS, enabled: true },
  };

  let redis: FakeRedis;
  let audience: { value: string; label: string | null }[];
  let env: Record<string, string>;
  let signIn: WaSignInService;
  let inbound: WaSignInInboundService;
  let page: BotPagePublicService;
  let provider: MetaWhatsAppProvider;
  let sendText: jest.Mock;
  /** Each browser's visitor, by the cookie it sends. */
  let browser: string;
  /** When each browser's cookie says it was verified. */
  const verifiedAt = new Map<string, Date | null>();
  const identities = new Map<
    string,
    { channel: string; externalId: string; verified: boolean }[]
  >();
  const contactOfVisitor = new Map<string, string>();

  const conversations = {
    resolveVerifiedContact: jest.fn(
      async (
        _scope: unknown,
        verified: { channel: string; externalId: string },
        device: { channel: string; externalId: string },
      ) => {
        const contactId = `contact-${verified.externalId}`;
        contactOfVisitor.set(device.externalId, contactId);
        identities.set(contactId, [{ ...verified, verified: true }]);
        return { id: contactId };
      },
    ),
    contactByIdentity: jest.fn(
      async (_s: unknown, _c: unknown, visitorId: string) => {
        const id = contactOfVisitor.get(visitorId);
        return id ? { id } : null;
      },
    ),
    identityOf: jest.fn(
      async (contactId: string, channel: string) =>
        (identities.get(contactId) ?? []).find((i) => i.channel === channel) ??
        null,
    ),
  };
  const engine = { respond: jest.fn() };

  const db = {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('FROM chatbot_audience')) {
        return sql.includes('LIMIT 1') ? audience.slice(0, 1) : audience;
      }
      return [];
    }),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    identities.clear();
    contactOfVisitor.clear();
    verifiedAt.clear();
    redis = new FakeRedis();
    audience = [{ value: '+919811112222', label: 'Rohan Mehta' }];
    env = {
      WHATSAPP_PHONE_NUMBER_ID: VERIFY_NUMBER_ID,
      WHATSAPP_VERIFY_DISPLAY_NUMBER: '+91 98000 00000',
    };
    const config = { get: (key: string) => env[key] };
    signIn = new WaSignInService(redis as never, db as never, config as never);
    provider = new MetaWhatsAppProvider({
      whatsapp: {
        phoneNumberId: VERIFY_NUMBER_ID,
        accessToken: 't',
        graphApiVersion: 'v25.0',
      },
    } as never);
    sendText = jest.fn(async () => ({ providerMessageId: 'wamid.out' }));
    inbound = new WaSignInInboundService(
      signIn,
      conversations as never,
      {
        resolveForInbound: async () => ({
          creds: { phoneNumberId: VERIFY_NUMBER_ID },
        }),
      } as never,
      { sendText } as never,
    );
    browser = 'visitor-A';
    const visitors = {
      read: jest.fn(async () => ({
        id: browser,
        chatbotId: BOT_ID,
        verifiedAt: verifiedAt.get(browser) ?? null,
        issuedAt: new Date(),
      })),
      newVisitor: jest.fn(),
      issue: jest.fn(
        async (_res: unknown, v: { id: string; verifiedAt: Date | null }) => {
          verifiedAt.set(v.id, v.verifiedAt);
          return { ...v, token: 't' };
        },
      ),
    };
    page = new BotPagePublicService(
      { findAvailable: jest.fn().mockResolvedValue(available) } as never,
      {
        eligibility: jest.fn().mockResolvedValue({ eligible: false }),
      } as never,
      visitors as never,
      {} as never,
      new BotPageRateLimitService(redis as never, { emit: jest.fn() } as never),
      { siteKey: null } as never,
      conversations as never,
      engine as never,
      { emit: jest.fn() } as never,
      {
        jwt: { accessToken: { secret: 's' } },
        botPage: {},
        nodeEnv: 'production',
      } as never,
      {} as never,
      {} as never,
      {} as never,
      { manager: db } as never,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      signIn,
    );
  });

  const req = { ip: '203.0.113.9', headers: {} } as never;
  const res = {} as never;
  const deliver = async (body: unknown) => {
    const [message] = provider.parseInbound(body);
    return inbound.intercept(message);
  };
  const startCode = async () => (await page.waStart('sunrise', req, res)).code;
  const poll = () => page.waStatus('sunrise', req, res);
  const lastReply = () =>
    sendText.mock.calls[sendText.mock.calls.length - 1]?.[1];

  it('reads the code in the message, whatever the case and spacing', () => {
    expect(verifyCodeIn('Verify my number · k7f2qx')).toBe('K7F2QX');
    expect(verifyCodeIn('  verify my number K7F2QX ')).toBe('K7F2QX');
    expect(verifyCodeIn('Verify my number · K7F2')).toBeNull();
    expect(verifyCodeIn('please verify my number K7F2QX')).toBeNull();
  });

  it('offers it only on an invite page with a phone on the list, with a 6-character code', async () => {
    expect(await page.whatsappOptions(available as never)).toEqual({
      signIn: true,
      chatLink: null,
    });
    const started = await page.waStart('sunrise', req, res);
    expect(started.code).toMatch(new RegExp(`^[${WA_SIGN_IN.alphabet}]{6}$`));
    expect(started.link).toBe(
      `https://wa.me/919800000000?text=${encodeURIComponent(`Verify my number · ${started.code}`)}`,
    );
    audience = [];
    expect(await page.whatsappOptions(available as never)).toBeUndefined();
  });

  it('a recorded webhook signs in the browser that asked, and only that one', async () => {
    const code = await startCode();
    expect(await poll()).toEqual({ state: 'waiting' });

    expect(await deliver(verifyMessage(code))).toBe(true);
    expect(lastReply()).toBe(WA_SIGN_IN_SIGNED_IN);
    expect(conversations.resolveVerifiedContact).toHaveBeenCalledWith(
      { chatbotId: BOT_ID },
      { channel: ConversationChannel.WHATSAPP, externalId: ROHAN },
      { channel: ConversationChannel.WEB, externalId: 'visitor-A' },
    );

    // Another browser polling gets nothing.
    browser = 'visitor-B';
    expect(await poll()).toEqual({ state: 'waiting' });

    browser = 'visitor-A';
    expect(await poll()).toMatchObject({
      state: 'ready',
      signedInAs: '•••• 2222',
      signedInName: 'Rohan',
    });
    // Collected once: a second poll is a normal session from now on.
    expect(await poll()).toEqual({ state: 'waiting' });
    expect(engine.respond).not.toHaveBeenCalled();
  });

  it('refuses a number not on the list, with the one fixed reply', async () => {
    const code = await startCode();
    expect(await deliver(verifyMessage(code, '919833334444'))).toBe(true);
    expect(lastReply()).toBe(WA_SIGN_IN_REFUSED);
    expect(await poll()).toEqual({ state: 'waiting' });
  });

  it('refuses an expired code', async () => {
    const code = await startCode();
    const key = `bp:wa:code:${code}`;
    const grant = JSON.parse(redis.values.get(key)!);
    redis.values.set(key, JSON.stringify({ ...grant, exp: Date.now() - 1 }));
    await deliver(verifyMessage(code));
    expect(lastReply()).toBe(WA_SIGN_IN_REFUSED);
    expect(await poll()).toEqual({ state: 'waiting' });
  });

  it('refuses a code used once already, and a code taken by another number first', async () => {
    const code = await startCode();
    await deliver(verifyMessage(code));
    expect(lastReply()).toBe(WA_SIGN_IN_SIGNED_IN);
    // The same code again, from the same listed number (a new message id).
    redis.values.clear();
    await deliver(verifyMessage(code, ROHAN, 'wamid.again'));
    expect(lastReply()).toBe(WA_SIGN_IN_REFUSED);

    // A forwarded code: someone else sends it first, so it burns and Rohan can't use it either.
    const second = await startCode();
    audience.push({ value: '919855556666', label: null });
    await deliver(verifyMessage(second, '919833334444', 'wamid.thief'));
    expect(lastReply()).toBe(WA_SIGN_IN_REFUSED);
    await deliver(verifyMessage(second, ROHAN, 'wamid.late'));
    expect(lastReply()).toBe(WA_SIGN_IN_REFUSED);
  });

  it('a new code replaces the browser’s old one', async () => {
    const first = await startCode();
    const second = await startCode();
    await deliver(verifyMessage(first));
    expect(lastReply()).toBe(WA_SIGN_IN_REFUSED);
    await deliver(verifyMessage(second, ROHAN, 'wamid.second'));
    expect(lastReply()).toBe(WA_SIGN_IN_SIGNED_IN);
  });

  it('a sender with only a business-scoped id is refused: the number can’t be proven', async () => {
    const code = await startCode();
    const body = verifyMessage(code);
    const message = body.entry[0].changes[0].value.messages[0];
    delete message.from;
    message.from_user_id = 'IN.13491208655302741918';
    expect(await deliver(body)).toBe(true);
    expect(lastReply()).toBe(WA_SIGN_IN_REFUSED);
    expect(conversations.resolveVerifiedContact).not.toHaveBeenCalled();
  });

  it('rate limits: 5 codes per browser, 5 tries per number, one fixed reply a minute', async () => {
    for (let i = 0; i < WA_SIGN_IN.perBrowser; i++) await startCode();
    const refused = await page
      .waStart('sunrise', req, res)
      .catch((e: HttpException) => e);
    expect((refused as HttpException).getStatus()).toBe(429);

    sendText.mockClear();
    for (let i = 0; i < 7; i++) {
      await deliver(verifyMessage(`WRONG${i}`, '919833334444', `wamid.w${i}`));
    }
    // Seven wrong codes: one reply, then silence for the minute.
    expect(sendText).toHaveBeenCalledTimes(1);
    // The number is now over 5 tries: even a real code is refused.
    browser = 'visitor-C';
    audience.push({ value: '919833334444', label: null });
    const code = await startCode();
    await deliver(verifyMessage(code, '919833334444', 'wamid.real'));
    expect(await poll()).toEqual({ state: 'waiting' });
  });

  it('a redelivered message does nothing the second time', async () => {
    const code = await startCode();
    const body = verifyMessage(code);
    await deliver(body);
    sendText.mockClear();
    expect(await deliver(body)).toBe(true);
    expect(sendText).not.toHaveBeenCalled();
  });

  it('an ordinary message on the verification number goes on as today', async () => {
    const body = recordedWebhook('wa-sign-in-verify');
    body.entry[0].changes[0].value.messages[0].text.body =
      'What are your opening hours?';
    expect(await deliver(body)).toBe(false);
    expect(sendText).not.toHaveBeenCalled();
  });

  it('a verify message to another number goes on as today', async () => {
    env.WHATSAPP_VERIFY_PHONE_NUMBER_ID = 'some-other-number';
    const code = await startCode();
    expect(await deliver(verifyMessage(code))).toBe(false);
  });

  it('off by its kill switch, or without the display number', async () => {
    env.ASSISTANT_WA_SIGNIN_ENABLED = 'false';
    expect(signIn.enabled()).toBe(false);
    expect(await deliver(verifyMessage('ABCDEF'))).toBe(false);
    env.ASSISTANT_WA_SIGNIN_ENABLED = 'true';
    delete env.WHATSAPP_VERIFY_DISPLAY_NUMBER;
    expect(signIn.enabled()).toBe(false);
  });

  it('removing the number from the list signs the browser out', async () => {
    const code = await startCode();
    await deliver(verifyMessage(code));
    expect(await poll()).toMatchObject({ state: 'ready' });
    const requireReady = (
      page as unknown as {
        requireReady: (a: unknown, r: unknown) => Promise<unknown>;
      }
    ).requireReady.bind(page);
    await expect(requireReady(available, req)).resolves.toMatchObject({
      phone: ROHAN,
    });
    audience = [];
    // The next message: requireReady → recheck finds the phone no longer listed.
    await expect(
      (
        page as unknown as {
          requireReady: (a: unknown, r: unknown) => Promise<unknown>;
        }
      ).requireReady(available, req),
    ).rejects.toBeInstanceOf(HttpException);
  });
});
