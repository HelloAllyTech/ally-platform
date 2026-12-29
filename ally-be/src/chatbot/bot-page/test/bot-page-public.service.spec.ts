import { HttpException } from '@nestjs/common';
import { ErrorCode } from '../../../exception/error-code.enum';
import {
  WaHandledBy,
  WaUnansweredReason,
} from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import {
  BotPageAccess,
  BotPageStatus,
  PrechatFieldType,
} from '../../enum/bot-page.enum';
import {
  AgentRuntimeUsed,
  ChatbotAccessMode,
  ChatbotStatus,
} from '../../enum/chatbot.enum';
import { ConversationChannel } from '../../enum/conversation.enum';
import { AGENT_FALLBACK_EVENT } from '../../type/agent-runtime.event';
import { defaultBotPageSettings } from '../../type/bot-page.type';
import {
  BOT_PAGE_IP_LIMITS,
  BotPageRateLimitService,
} from '../bot-page-rate-limit.service';
import {
  BotPagePublicService,
  WEB_CHANNEL,
  indiaEmergencyWording,
  publicCitations,
} from '../bot-page-public.service';
import type { BotPageVisitor } from '../bot-page-visitor.service';
import { FakeRedis } from './fake-redis';

const BOT_ID = 'bot-1';
const chatbot = {
  id: BOT_ID,
  name: 'Sunrise Mind',
  status: ChatbotStatus.LIVE,
  accessMode: ChatbotAccessMode.LISTED,
  persona: {},
  settings: {},
};

function availableFor(access: BotPageAccess, prechat = false) {
  const settings = defaultBotPageSettings({
    name: 'Sunrise Mind',
    crisisSafetyOn: true,
  });
  if (prechat) {
    settings.prechat = [
      {
        id: 'name',
        label: 'Your name',
        type: PrechatFieldType.TEXT,
        required: true,
      },
    ];
  }
  return {
    page: {
      id: 'page-1',
      chatbotId: BOT_ID,
      slug: 'sunrise',
      publicId: 'k7m2p9qa',
      status: BotPageStatus.ON,
      access,
      settings,
    },
    chatbot,
    settings,
    botSettings: {
      ...DEFAULT_WHATSAPP_SETTINGS,
      enabled: true,
      conversationIdleMinutes: 60,
    },
  };
}

const DECISION = {
  handledBy: WaHandledBy.RAG,
  body: 'Sessions cost 1500.',
  citations: [
    {
      document_title: 'Fees',
      source_url: 'https://sunrise.example/fees',
      chunk_id: 'c1',
      document_id: 'd1',
      similarity: 0.9,
    },
    {
      document_title: 'Fees',
      source_url: 'https://sunrise.example/fees',
      chunk_id: 'c2',
      document_id: 'd1',
      similarity: 0.8,
    },
  ],
  retrievalMeta: { prompt_version: 3 },
  language: 'en',
  agent: {
    runtime: AgentRuntimeUsed.V2,
    runId: 'run-1',
    conversationId: 'conv-1',
    trace: [],
  },
};

function harness(
  access = BotPageAccess.INVITE,
  opts: { prechat?: boolean } = {},
) {
  const available = availableFor(access, opts.prechat);
  const redis = new FakeRedis();
  const emit = jest.fn();
  let visitor: BotPageVisitor | null = null;
  const issued: BotPageVisitor[] = [];
  const visitors = {
    read: jest.fn(async () => visitor),
    newVisitor: jest.fn(() => ({
      id: 'visitor-1',
      chatbotId: BOT_ID,
      verifiedAt: null,
      issuedAt: new Date(),
    })),
    issue: jest.fn(async (_res: unknown, v: BotPageVisitor) => {
      issued.push(v);
      return { ...v, token: 'signed-token' };
    }),
    rotateIfDue: jest.fn(),
    signOut: jest.fn(),
  };
  const pageAccess = {
    eligibility: jest.fn().mockResolvedValue({ eligible: false }),
  };
  const otp = {
    send: jest.fn().mockResolvedValue('sent'),
    check: jest.fn().mockResolvedValue('ok'),
  };
  const turnstile = {
    verify: jest.fn().mockResolvedValue(true),
    siteKey: null,
  };
  const conversation = {
    id: 'conv-1',
    metadata: {} as Record<string, unknown>,
  };
  const stored: Record<string, unknown>[] = [];
  const conversations = {
    resolveContact: jest.fn().mockResolvedValue({ id: 'contact-1' }),
    contactByIdentity: jest.fn().mockResolvedValue({ id: 'contact-1' }),
    identityOf: jest
      .fn()
      .mockResolvedValue({ externalId: 'asha@example.com', verified: true }),
    resolveVerifiedContact: jest.fn().mockResolvedValue({ id: 'contact-1' }),
    openConversation: jest.fn().mockResolvedValue(conversation),
    currentConversation: jest.fn().mockResolvedValue(conversation),
    closeConversation: jest.fn(),
    leaveForNewChat: jest.fn().mockResolvedValue('closed'),
    recentMessages: jest.fn().mockResolvedValue([]),
    latestMetadata: jest.fn().mockResolvedValue(null),
    setMetadata: jest.fn(),
    appendMessage: jest.fn(
      async (_c: string, message: Record<string, unknown>) => {
        const row = { ...message, id: `msg-${stored.length + 1}` };
        stored.push(row);
        return row;
      },
    ),
    updateMessage: jest.fn(),
    recentHistory: jest
      .fn()
      .mockResolvedValue([{ role: 'user', content: 'how much?' }]),
  };
  const engine = {
    respond: jest.fn().mockResolvedValue(DECISION),
    // FX21 H1: the check a page limit runs before it may refuse; no crisis by default.
    crisisAtGate: jest.fn().mockResolvedValue(null),
  };
  const leads = { afterTurn: jest.fn().mockResolvedValue(false) };
  // The inbox (chunk 11a): decisions pass through unchanged unless a test says otherwise.
  const handover = {
    afterDecision: jest.fn(async (_c: unknown, _id: string, d: unknown) => d),
    markNeedsPerson: jest.fn(),
  };
  const inboxEvents = { listenVisitor: jest.fn(async () => () => undefined) };
  const unansweredValues = jest.fn().mockReturnThis();
  /** Raw queries the feedback route runs (chunk Q2a): the message lookup, then the upsert. */
  const db = { query: jest.fn() };
  const unanswered = {
    manager: db,
    createQueryBuilder: () => ({
      insert: () => ({
        into: () => ({
          values: unansweredValues,
          orIgnore: () => ({ execute: jest.fn() }),
        }),
      }),
    }),
  };
  unansweredValues.mockReturnValue({
    orIgnore: () => ({ execute: jest.fn() }),
  });
  const service = new BotPagePublicService(
    {
      findAvailable: jest.fn().mockResolvedValue(available),
      link: (publicId: string) => `https://chat.ally.test/chat/${publicId}`,
    } as never,
    pageAccess as never,
    visitors as never,
    otp as never,
    new BotPageRateLimitService(redis as never, { emit } as never),
    turnstile as never,
    conversations as never,
    engine as never,
    { emit } as never,
    {
      jwt: { accessToken: { secret: 's' } },
      botPage: { origin: 'https://chat.ally.test' },
      nodeEnv: 'production',
    } as never,
    leads as never,
    handover as never,
    inboxEvents as never,
    unanswered as never,
  );
  const req = { ip: '203.0.113.9', headers: {} } as never;
  const res = {} as never;
  return {
    available,
    service,
    visitors,
    pageAccess,
    otp,
    turnstile,
    conversations,
    conversation,
    engine,
    emit,
    stored,
    unansweredValues,
    db,
    handover,
    issued,
    req,
    res,
    setVisitor: (v: Partial<BotPageVisitor> | null) => {
      visitor = v
        ? {
            id: 'visitor-1',
            chatbotId: BOT_ID,
            verifiedAt: null,
            issuedAt: new Date(),
            ...v,
          }
        : null;
    },
  };
}

async function errorCodeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return ((error as HttpException).getResponse() as { errorCode: string })
      .errorCode;
  }
  throw new Error('expected a refusal');
}

describe('BotPagePublicService', () => {
  describe('view (what the browser learns)', () => {
    it('shows branding and questions, nothing internal', () => {
      const { service, available } = harness();
      const view = service.view(available as never);
      expect(Object.keys(view).sort()).toEqual(
        [
          'access',
          'branding',
          'crisis',
          'disclaimer',
          'language',
          'maxMessageChars',
          'notice',
          'prechat',
          'publicId',
          'slug',
          'suggestedQuestions',
          'turnstileSiteKey',
        ].sort(),
      );
      expect(JSON.stringify(view)).not.toMatch(
        /bot-1|page-1|systemPrompt|retrieval/,
      );
      // FX1 N31 (3 Dec, replacing R6 on stop screens): an assistant in India (no time zone set)
      // gives 112 and Tele-MANAS first, then the builder's confirmed numbers; always the link.
      expect(view.crisis).toEqual({
        numbers: '112, Tele-MANAS 14416',
        helplineUrl: 'https://findahelpline.com',
        // UX2 stop 2: not a helpline (no Mental health pack), so the compact line.
        compact: true,
      });
    });
  });

  describe('safety notices on the page (never removable)', () => {
    const HEALTH =
      'This is an automated bot. It is not a crisis service or medical advice: in an emergency, contact your local emergency number.';
    // What a visitor sees from an assistant in India (no time zone set): "call 112".
    const SHOWN = indiaEmergencyWording(HEALTH);

    function packed(safetyPack: string | null, stored = '') {
      const h = harness();
      Object.assign(h.available, {
        chatbot: { ...chatbot, safetyPack },
      });
      h.available.settings.branding.disclaimer = stored;
      return h;
    }

    it('always shows the fixed AI / people-may-read notice', () => {
      const { service, available } = packed(null);
      const view = service.view(available as never);
      expect(view.notice).toContain(
        'You are chatting with an AI bot. The AI and people at Sunrise Mind may read this chat.',
      );
      // No pack: the retired free-text disclaimer stays hidden.
      expect(view.disclaimer).toBeNull();
    });

    it("shows a health pack's required disclaimer even though the free-text one is retired", () => {
      const { service, available } = packed('mental_health', 'Old disclaimer');
      const view = service.view(available as never);
      expect(view.disclaimer).toBe(SHOWN);
      expect(JSON.stringify(view)).not.toContain('Old disclaimer');
    });

    it("shows the owner's longer wording when it still contains the pack's", () => {
      const own = `${HEALTH} Bookings only.`;
      const { service, available } = packed('medical', own);
      expect(service.view(available as never).disclaimer).toBe(
        indiaEmergencyWording(own),
      );
    });

    it('does not repeat the disclaimer when the notice already carries it', () => {
      const { service, available } = packed('mental_health');
      available.botSettings.disclaimerText = `You are chatting with an AI bot; our team may read this chat. ${HEALTH}`;
      const view = service.view(available as never);
      expect(view.notice).toContain(SHOWN);
      expect(view.disclaimer).toBeNull();
    });

    it('outside India, keeps the local emergency number', () => {
      const { service, available } = packed('mental_health');
      Object.assign(available.chatbot, {
        settings: { ...available.chatbot.settings, timeZone: 'Europe/London' },
      });
      expect(service.view(available as never).disclaimer).toBe(HEALTH);
    });

    it('a pack without a disclaimer adds none', () => {
      const { service, available } = packed('standard', 'Old disclaimer');
      expect(service.view(available as never).disclaimer).toBeNull();
    });
  });

  describe('sign-out and sign out on close (RX1 G2)', () => {
    function withPack(safetyPack: string | null, signOutOnClose?: boolean) {
      const h = harness(BotPageAccess.PUBLIC);
      Object.assign(h.available, { chatbot: { ...chatbot, safetyPack } });
      if (signOutOnClose !== undefined) {
        Object.assign(h.available.settings, { signOutOnClose });
      }
      return h;
    }

    it('a Mental health pack page signs people out when they close it, by default', async () => {
      const h = withPack('mental_health');
      await h.service.session('sunrise', {}, h.req, h.res);
      expect(h.issued[0].sessionOnly).toBe(true);
    });

    it('other pages keep the week-long cookie', async () => {
      const h = withPack(null);
      await h.service.session('sunrise', {}, h.req, h.res);
      expect(h.issued[0].sessionOnly).toBe(false);
    });

    it("the owner's setting wins over the pack's default, either way", async () => {
      const off = withPack('mental_health', false);
      await off.service.session('sunrise', {}, off.req, off.res);
      expect(off.issued[0].sessionOnly).toBe(false);
      const on = withPack(null, true);
      await on.service.session('sunrise', {}, on.req, on.res);
      expect(on.issued[0].sessionOnly).toBe(true);
    });

    it('signing out clears the cookie and keeps the conversation', async () => {
      const h = harness();
      h.setVisitor({ verifiedAt: new Date(), tokenId: 'jti-1' });
      expect(await h.service.signOut('sunrise', h.req, h.res)).toEqual({
        ok: true,
      });
      expect(h.visitors.signOut).toHaveBeenCalledWith(
        h.res,
        BOT_ID,
        expect.objectContaining({ tokenId: 'jti-1' }),
      );
      expect(h.conversations.closeConversation).not.toHaveBeenCalled();
    });
  });

  describe('session', () => {
    it('public: checks the bot check, then lets the visitor in', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      expect(
        await h.service.session('sunrise', {}, h.req, h.res),
      ).toMatchObject({ state: 'ready', intakeDone: true });
      expect(h.turnstile.verify).toHaveBeenCalled();
      expect(h.issued).toHaveLength(1);
    });

    it('public: refuses a failed bot check', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.turnstile.verify.mockResolvedValue(false);
      expect(
        await errorCodeOf(h.service.session('sunrise', {}, h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_BOT_CHECK_FAILED);
    });

    it('invite: asks for an email first', async () => {
      const h = harness();
      expect(await h.service.session('sunrise', {}, h.req, h.res)).toEqual({
        state: 'needs_email',
        intakeDone: false,
        signedInAs: null,
      });
    });

    it('invite (28 Dec): an uninvited email is told it is not assigned; only the invited one gets a code', async () => {
      const h = harness();
      expect(
        await errorCodeOf(
          h.service.session(
            'sunrise',
            { email: 'who@example.com' },
            h.req,
            h.res,
          ),
        ),
      ).toBe(ErrorCode.BOT_PAGE_NOT_ALLOWED);
      expect(h.otp.send).not.toHaveBeenCalled();
      h.pageAccess.eligibility.mockResolvedValue({ eligible: true });
      expect(
        await h.service.session(
          'sunrise',
          { email: 'asha@example.com' },
          h.req,
          h.res,
        ),
      ).toMatchObject({ state: 'needs_code' });
      expect(h.otp.send).toHaveBeenCalledTimes(1);
      expect(h.otp.send.mock.calls[0][1]).toBe('asha@example.com');
    });

    it.each(['too_many', 'failed'])(
      'invite: a listed email whose code was not sent (%s) still waits for a code',
      async (outcome) => {
        const h = harness();
        h.pageAccess.eligibility.mockResolvedValue({ eligible: true });
        h.otp.send.mockResolvedValue(outcome);
        expect(
          await h.service.session(
            'sunrise',
            { email: 'asha@example.com' },
            h.req,
            h.res,
          ),
        ).toMatchObject({ state: 'needs_code' });
      },
    );

    it('invite: a visitor verified recently, and still invited, goes straight in', async () => {
      const h = harness();
      h.setVisitor({ verifiedAt: new Date() });
      h.pageAccess.eligibility.mockResolvedValue({ eligible: true });
      expect(
        await h.service.session('sunrise', {}, h.req, h.res),
      ).toMatchObject({
        state: 'ready',
        signedInAs: 'a***@example.com',
      });
    });

    it('limits session starts per IP', async () => {
      const h = harness();
      for (let i = 0; i < BOT_PAGE_IP_LIMITS.session.perHour; i++)
        await h.service.session('sunrise', {}, h.req, h.res);
      expect(
        await errorCodeOf(h.service.session('sunrise', {}, h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_THROTTLED);
    });

    it("doesn't count a returning visitor reopening the page", async () => {
      const h = harness();
      h.setVisitor({ verifiedAt: new Date() });
      for (let i = 0; i <= BOT_PAGE_IP_LIMITS.session.perHour + 5; i++)
        await h.service.session('sunrise', {}, h.req, h.res);
    });
  });

  describe('verify', () => {
    it.each([
      ['wrong', ErrorCode.BOT_PAGE_CODE_WRONG],
      ['expired', ErrorCode.BOT_PAGE_CODE_EXPIRED],
      ['too_many', ErrorCode.BOT_PAGE_CODE_TOO_MANY],
    ])('maps a %s code', async (result, code) => {
      const h = harness();
      h.setVisitor({});
      h.otp.check.mockResolvedValue(result);
      expect(
        await errorCodeOf(
          h.service.verify(
            'sunrise',
            { email: 'asha@example.com', code: '123456' },
            h.req,
            h.res,
          ),
        ),
      ).toBe(code);
    });

    it('a right code links the email to the visitor and marks them verified', async () => {
      const h = harness();
      h.setVisitor({});
      h.pageAccess.eligibility.mockResolvedValue({ eligible: true });
      const session = await h.service.verify(
        'sunrise',
        { email: 'Asha@Example.com', code: '123456' },
        h.req,
        h.res,
      );
      expect(session.state).toBe('ready');
      expect(h.conversations.resolveVerifiedContact).toHaveBeenCalledWith(
        { chatbotId: BOT_ID },
        { channel: ConversationChannel.EMAIL, externalId: 'asha@example.com' },
        { channel: ConversationChannel.WEB, externalId: 'visitor-1' },
        expect.any(Date),
      );
      expect(h.issued[h.issued.length - 1]?.verifiedAt).toBeInstanceOf(Date);
    });

    it('needs a session first', async () => {
      const h = harness();
      expect(
        await errorCodeOf(
          h.service.verify(
            'sunrise',
            { email: 'a@b.co', code: '123456' },
            h.req,
            h.res,
          ),
        ),
      ).toBe(ErrorCode.BOT_PAGE_START_AGAIN);
    });
  });

  describe('admit (refusals before anything is stored)', () => {
    it('FX2 M2: lets a signed-in visitor taken off the list through, marked removed, so the engine runs the crisis check', async () => {
      const h = harness();
      h.setVisitor({ verifiedAt: new Date() });
      h.pageAccess.eligibility.mockResolvedValue({ eligible: false });
      const admitted = await h.service.admit(
        'sunrise',
        'I feel like ending my life',
        h.req,
        h.res,
      );
      expect(admitted.ready).toMatchObject({
        removed: true,
        eligibility: { eligible: false },
      });
    });

    it('still refuses a removed visitor who never proved who they are here', async () => {
      const h = harness();
      h.setVisitor({ verifiedAt: new Date() });
      h.pageAccess.eligibility.mockResolvedValue({ eligible: false });
      (h.service as any).conversations.contactByIdentity.mockResolvedValue(
        null,
      );
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'hi', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_NOT_ON_LIST);
    });

    it('refuses an unverified visitor on an invite page', async () => {
      const h = harness();
      h.setVisitor({});
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'hi', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_START_AGAIN);
    });

    it('refuses an empty or too-long message', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.setVisitor({});
      expect(
        await errorCodeOf(h.service.admit('sunrise', '   ', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_MESSAGE_TOO_LONG);
      expect(
        await errorCodeOf(
          h.service.admit('sunrise', 'x'.repeat(1001), h.req, h.res),
        ),
      ).toBe(ErrorCode.BOT_PAGE_MESSAGE_TOO_LONG);
      // TE1 findings (#17): over the 2000 ceiling, the same refusal (the body has no cap of its own).
      expect(
        await errorCodeOf(
          h.service.admit('sunrise', 'x'.repeat(2500), h.req, h.res),
        ),
      ).toBe(ErrorCode.BOT_PAGE_MESSAGE_TOO_LONG);
    });

    it('limits messages per visitor per hour', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.available.settings.limits.messagesPerVisitorPerHour = 2;
      h.setVisitor({});
      await h.service.admit('sunrise', 'one', h.req, h.res);
      await h.service.admit('sunrise', 'two', h.req, h.res);
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'three', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_THROTTLED);
    });

    it('says busy once the bot’s daily cap is used, and alerts once', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.available.settings.limits.dailyCapPerBot = 1;
      h.setVisitor({});
      await h.service.admit('sunrise', 'one', h.req, h.res);
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'two', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_BUSY_UNAVAILABLE);
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'three', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_BUSY_UNAVAILABLE);
      expect(
        h.emit.mock.calls.filter(([name]) => name === 'exception'),
      ).toHaveLength(1);
    });

    it('asks for the pre-chat answers before the first message', async () => {
      const h = harness(BotPageAccess.PUBLIC, { prechat: true });
      h.setVisitor({});
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'hi', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_INTAKE_REQUIRED);
      h.conversation.metadata = { intake: { answers: [] } };
      await expect(
        h.service.admit('sunrise', 'hi', h.req, h.res),
      ).resolves.toMatchObject({ text: 'hi' });
    });

    it('R1: a crisis message is accepted with the pre-chat questions unanswered, and gets the crisis reply', async () => {
      const h = harness(BotPageAccess.PUBLIC, { prechat: true });
      h.setVisitor({});
      // FX21 H1: the pre-chat questions are one of the page's limits; a crisis template passes.
      h.engine.crisisAtGate.mockImplementation(
        async (turn: { text: string }) =>
          /end it/.test(turn.text) ? { kind: 'template' } : null,
      );
      // An ordinary message is still asked for the answers first.
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'hi', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_INTAKE_REQUIRED);
      const admitted = await h.service.admit(
        'sunrise',
        'I want to end it',
        h.req,
        h.res,
      );
      expect(admitted.text).toBe('I want to end it');
      h.engine.respond.mockResolvedValueOnce({
        handledBy: WaHandledBy.CRISIS,
        body: 'Please reach out now: https://findahelpline.com',
      });
      const final = await h.service.respond(admitted);
      expect(final.reply).toContain('https://findahelpline.com');
      expect(final.rateable).toBe(false);
      expect(h.engine.respond.mock.calls[0][0].text).toBe('I want to end it');
      // The questions still apply to the next ordinary message.
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'thanks', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_INTAKE_REQUIRED);
    });
  });

  describe('respond', () => {
    async function answer(h: ReturnType<typeof harness>, live?: never) {
      h.setVisitor({});
      const admitted = await h.service.admit(
        'sunrise',
        ' how much? ',
        h.req,
        h.res,
      );
      return h.service.respond(admitted, live);
    }

    it('stage 6: a blocked turn returns its state with the fixed notification', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.engine.respond.mockResolvedValueOnce({
        handledBy: WaHandledBy.RATE_LIMITED,
        body: 'This bot is not available right now.',
        limited: 'out_of_credits',
        blocked: 'OUT_OF_CREDITS',
      });
      const final = await answer(h);
      expect(final.blocked).toBe('OUT_OF_CREDITS');
      expect(final.rateable).toBe(false);
    });

    it('stage 5: an erase step answers with its fixed reply for the signed-in visitor; no engine run', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      const privacy = {
        beforeTurn: jest.fn().mockResolvedValue({
          kind: 'erase_confirm',
          body: 'Do you want me to erase…',
          handledBy: WaHandledBy.TEMPLATE,
        }),
        consentQuestion: jest.fn().mockResolvedValue(null),
        nameNotice: jest.fn().mockResolvedValue(null),
      };
      Object.assign(h.service, { privacy });
      Object.assign(h.engine, {
        isCrisisKeyword: jest.fn().mockResolvedValue(false),
      });
      const final = await answer(h);
      expect(h.engine.respond).not.toHaveBeenCalled();
      expect(privacy.beforeTurn).toHaveBeenCalledWith(
        expect.objectContaining({ crisisKeyword: false, text: 'how much?' }),
      );
      expect(final.reply).toContain('Do you want me to erase…');
      expect(final.rateable).toBe(false);
    });

    it('stage 5: the consent question follows the agent’s own reply, as its own card (UX2)', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      const privacy = {
        beforeTurn: jest.fn().mockResolvedValue(null),
        consentQuestion: jest.fn().mockResolvedValue('Can I remember?'),
        nameNotice: jest.fn().mockResolvedValue(null),
      };
      Object.assign(h.service, { privacy });
      Object.assign(h.engine, {
        isCrisisKeyword: jest.fn().mockResolvedValue(false),
      });
      // UX2 (§8): not on the first message: the first question gets a plain answer.
      const first = await answer(h);
      expect(first.reply).not.toMatch(/Can I remember/);
      expect(first.consent).toBeUndefined();
      expect(privacy.consentQuestion).not.toHaveBeenCalled();

      // From the second, its own message and card with two buttons, never stuck onto the answer.
      h.conversations.recentHistory.mockResolvedValue([
        { role: 'user', content: 'how much?' },
        { role: 'assistant', content: 'It is free.' },
        { role: 'user', content: 'and when?' },
      ]);
      const second = await answer(h);
      expect(second.reply).not.toMatch(/Can I remember/);
      expect(second.consent).toMatchObject({
        text: 'Can I remember?',
        yes: 'Yes',
        no: 'No',
      });
      expect(h.stored[h.stored.length - 1]).toMatchObject({
        direction: 'outbound',
        text: 'Can I remember?',
        handledBy: WaHandledBy.TEMPLATE,
      });
    });

    it('a notice that memory is on is told, with no Yes / No chips (FX1 N27)', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      const privacy = {
        beforeTurn: jest.fn().mockResolvedValue(null),
        memoryLine: jest.fn().mockResolvedValue({
          text: 'I remember what you tell me, so you don’t have to repeat it.',
          asks: false,
        }),
        consentQuestion: jest.fn(),
        nameNotice: jest.fn().mockResolvedValue(null),
      };
      Object.assign(h.service, { privacy });
      Object.assign(h.engine, {
        isCrisisKeyword: jest.fn().mockResolvedValue(false),
      });
      h.conversations.recentHistory.mockResolvedValue([
        { role: 'user', content: 'how much?' },
        { role: 'assistant', content: 'It is free.' },
        { role: 'user', content: 'and when?' },
      ]);
      const final = await answer(h);
      expect(final.consent?.text).toMatch(/I remember/);
      expect(final.consent?.yes).toBeUndefined();
      expect(final.consent?.no).toBeUndefined();
    });

    it('stores no reply while a team member holds the chat (chunk 11a)', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.engine.respond.mockResolvedValueOnce({
        handledBy: WaHandledBy.HELD,
        body: '',
        held: true,
      });
      const final = await answer(h);
      // Only the visitor's message: no assistant reply is stored or returned.
      expect(h.stored).toHaveLength(1);
      expect(h.stored[0]).toMatchObject({ direction: 'inbound', role: 'user' });
      expect(final).toMatchObject({ reply: '', held: true, rateable: false });
      expect(h.conversations.updateMessage).toHaveBeenCalledWith(
        h.stored[0].id,
        expect.objectContaining({ handledBy: WaHandledBy.HELD }),
      );
      expect(h.handover.afterDecision).toHaveBeenCalled();
    });

    it('still sends the crisis reply while a team member holds the chat (chunk 11a)', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.engine.respond.mockResolvedValueOnce({
        handledBy: WaHandledBy.CRISIS,
        body: 'Please call 14416 now.',
      });
      const final = await answer(h);
      expect(h.stored[1]).toMatchObject({
        direction: 'outbound',
        handledBy: WaHandledBy.CRISIS,
        text: 'Please call 14416 now.',
      });
      expect(final.reply).toBe('Please call 14416 now.');
      expect(final.held).toBeUndefined();
    });

    it('stores the message and the reply on the web channel, with the run behind it', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      const final = await answer(h);
      // TF1 round 2 (Saathi): the page shows the start notice above the chat, so the first reply
      // no longer repeats it (`SHOWS_NOTICE_ABOVE_CHAT`).
      const first = DECISION.body;
      expect(h.stored).toHaveLength(2);
      expect(h.stored[0]).toMatchObject({
        channel: 'web',
        direction: 'inbound',
        role: 'user',
        text: 'how much?',
      });
      expect(h.stored[1]).toMatchObject({
        channel: 'web',
        direction: 'outbound',
        role: 'assistant',
        text: first,
        handledBy: WaHandledBy.RAG,
        agentRunId: 'run-1',
        agentRuntime: AgentRuntimeUsed.V2,
        citations: DECISION.citations,
        retrievalMeta: DECISION.retrievalMeta,
        inReplyToId: 'msg-1',
      });
      expect(final).toEqual({
        reply: first,
        citations: [{ title: 'Fees', url: 'https://sunrise.example/fees' }],
        messageId: 'msg-2',
        conversationId: 'conv-1',
        rateable: true,
      });
    });

    it('runs the engine on the web channel, past the bot’s own WhatsApp access list', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      await answer(h);
      const [turn] = h.engine.respond.mock.calls[0];
      expect(turn.channel).toEqual(WEB_CHANNEL);
      expect(turn.chatbot.accessMode).toBe(ChatbotAccessMode.ANYONE);
      expect(turn.conversationId).toBe('conv-1');
      expect(turn.providerMessageId).toBe('msg-1');
      expect(turn.sender.label).not.toContain('visitor-1');
      // The bot itself is untouched: WhatsApp still reads its own accessMode.
      expect(chatbot.accessMode).toBe(ChatbotAccessMode.LISTED);
    });

    it('returns the same final with or without streaming', async () => {
      const a = harness(BotPageAccess.PUBLIC);
      const b = harness(BotPageAccess.PUBLIC);
      const streamed = await answer(a, { onEvent: jest.fn() } as never);
      const waited = await answer(b);
      expect(streamed).toEqual(waited);
    });

    it('files an unanswered question with the shared store’s ids', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.engine.respond.mockResolvedValue({
        ...DECISION,
        handledBy: WaHandledBy.DECLINED,
        unanswered: {
          reason: WaUnansweredReason.BELOW_THRESHOLD,
          topSimilarity: 0.31234,
          hitCount: 2,
        },
      });
      await answer(h);
      expect(h.unansweredValues).toHaveBeenCalledWith(
        expect.objectContaining({
          messageId: 'msg-1',
          conversationId: 'conv-1',
          questionText: 'how much?',
          reason: WaUnansweredReason.BELOW_THRESHOLD,
          topSimilarity: '0.3123',
          hitCount: 2,
        }),
      );
    });

    it('raises the decision’s alert and the fallback event', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      const alert = { type: 'Chatbot Crisis Keyword' };
      h.engine.respond.mockResolvedValue({
        ...DECISION,
        alert,
        agent: {
          runtime: AgentRuntimeUsed.V2_FAILED,
          runId: 'r',
          conversationId: 'c',
          fallbackReason: 'timeout',
        },
      });
      await answer(h);
      expect(h.emit).toHaveBeenCalledWith('exception', alert);
      expect(h.emit).toHaveBeenCalledWith(AGENT_FALLBACK_EVENT, {
        chatbot: { id: BOT_ID, name: 'Sunrise Mind' },
        reason: 'timeout',
      });
    });

    it('marks the message failed when the engine throws', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.engine.respond.mockRejectedValue(new Error('boom'));
      await expect(answer(h)).rejects.toThrow('boom');
      expect(h.conversations.updateMessage).toHaveBeenCalledWith(
        'msg-1',
        expect.objectContaining({ status: 'failed' }),
      );
    });

    it('carries the pre-chat answers to a new thread', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      const intake = { answers: [{ id: 'name', value: 'Asha' }] };
      h.conversations.latestMetadata.mockResolvedValue(intake);
      await answer(h);
      expect(h.conversations.setMetadata).toHaveBeenCalledWith('conv-1', {
        intake,
      });
    });
  });

  describe('intake, resume, new chat', () => {
    it('stores validated answers on the open thread', async () => {
      const h = harness(BotPageAccess.PUBLIC, { prechat: true });
      h.setVisitor({});
      await h.service.intake(
        'sunrise',
        { answers: [{ id: 'name', value: 'Asha' }] },
        h.req,
      );
      expect(h.conversations.setMetadata).toHaveBeenCalledWith('conv-1', {
        intake: expect.objectContaining({
          answers: [expect.objectContaining({ id: 'name', value: 'Asha' })],
        }),
      });
    });

    it('names the refused question', async () => {
      const h = harness(BotPageAccess.PUBLIC, { prechat: true });
      h.setVisitor({});
      try {
        await h.service.intake('sunrise', { answers: [] }, h.req);
        throw new Error('expected a refusal');
      } catch (error) {
        expect((error as HttpException).getResponse()).toMatchObject({
          errorCode: ErrorCode.BOT_PAGE_INTAKE_INVALID,
          details: { field: 'name' },
        });
      }
    });

    it('resumes the open thread with replies and their sources, nothing internal', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.setVisitor({});
      h.conversations.recentMessages.mockResolvedValue([
        {
          id: 'm1',
          role: 'user',
          text: 'how much?',
          citations: null,
          createdAt: new Date('2026-11-07T10:00:00Z'),
        },
        {
          id: 'm2',
          role: 'assistant',
          text: 'Sessions cost 1500.',
          citations: DECISION.citations,
          retrievalMeta: { x: 1 },
          agentRunId: 'run-1',
          handledBy: 'rag',
          createdAt: new Date('2026-11-07T10:00:05Z'),
        },
        {
          id: 'm3',
          role: 'assistant',
          text: '[erased]  ',
          citations: null,
          createdAt: new Date('2026-11-07T10:00:06Z'),
        },
      ]);
      const resumed = await h.service.conversation('sunrise', h.req);
      expect(resumed.messages[1]).toEqual({
        id: 'm2',
        role: 'assistant',
        text: 'Sessions cost 1500.',
        citations: [{ title: 'Fees', url: 'https://sunrise.example/fees' }],
        createdAt: '2026-11-07T10:00:05.000Z',
        rateable: true,
      });
    });

    it('S-168: a resumed reply keeps the thumb the visitor pressed', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.setVisitor({});
      h.conversations.recentMessages.mockResolvedValue([
        {
          id: 'm1',
          role: 'user',
          text: 'how much?',
          citations: null,
          createdAt: new Date('2026-11-07T10:00:00Z'),
        },
        {
          id: 'm2',
          role: 'assistant',
          text: 'Sessions cost 1500.',
          citations: null,
          handledBy: 'rag',
          createdAt: new Date('2026-11-07T10:00:05Z'),
        },
      ]);
      h.db.query.mockResolvedValueOnce([{ message_id: 'm2', rating: 'down' }]);
      const resumed = await h.service.conversation('sunrise', h.req);
      expect(resumed.messages[1]).toMatchObject({ id: 'm2', rating: 'down' });
      expect(resumed.messages[0]).not.toHaveProperty('rating');
      const [sql, params] = h.db.query.mock.calls[0];
      expect(sql).toContain('chatbot_message_feedback');
      // Only the replies that can be rated are looked up, in this conversation.
      expect(params[1]).toEqual(['m2']);
    });

    it('a resumed reply draws its card again, from what was kept with it (N-11)', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.setVisitor({});
      const confirmation = {
        action: 'create',
        list: 'Applications',
        title: 'Ravi Test',
        headline: 'application',
        details: [{ label: 'Service', value: 'Aids and appliances' }],
      };
      const parts = { done: { buttons: [] } };
      h.conversations.recentMessages.mockResolvedValue([
        {
          id: 'm1',
          role: 'user',
          text: 'Confirm',
          citations: null,
          retrievalMeta: { page_card: { confirmation } },
          createdAt: new Date('2026-11-07T10:00:00Z'),
        },
        {
          id: 'm2',
          role: 'assistant',
          text: 'Done: your application is sent (Ravi Test).',
          citations: null,
          retrievalMeta: { page_card: { confirmation, parts } },
          handledBy: 'tap',
          createdAt: new Date('2026-11-07T10:00:05Z'),
        },
      ]);
      const resumed = await h.service.conversation('sunrise', h.req);
      expect(resumed.messages[0]).not.toHaveProperty('confirmation');
      expect(resumed.messages[1]).toMatchObject({ confirmation, parts });
    });

    // FX21 TA-7: through `leaveForNewChat`, which closes the thread unless it is flagged for a
    // person (then it stays open for the team). Was `closeConversation`, which closed crisis chats.
    it('new chat leaves the open thread, never closing it directly', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.setVisitor({});
      await h.service.newConversation('sunrise', h.req);
      expect(h.conversations.leaveForNewChat).toHaveBeenCalledWith('conv-1');
      expect(h.conversations.closeConversation).not.toHaveBeenCalled();
    });
  });

  it('publicCitations keeps titles and http links only', () => {
    expect(
      publicCitations([
        { document_title: 'A', source_url: 'javascript:alert(1)' },
        { document_title: 'A', source_url: 'https://x' },
        { document_title: '', source_url: 'https://y' },
        { document_title: 'B', source_url: 'https://b' },
      ]),
    ).toEqual([
      { title: 'A', url: null },
      { title: 'B', url: 'https://b' },
    ]);
  });

  it('publicCitations never lists the setup working documents (TF1 round 2)', () => {
    expect(
      publicCitations([
        { document_title: 'What we learned', source_url: '' },
        { document_title: 'Owner notes', source_url: '' },
        { document_title: 'Guide', source_url: '' },
      ]),
    ).toEqual([{ title: 'Guide', url: null }]);
  });

  it('publicCitations shows a list record as the list and the record (chunk 6)', () => {
    expect(
      publicCitations([
        {
          document_title: 'Slots',
          section_path: 'Thu 19 Nov 2026, 11:15',
          source_url: '',
          record_id: 'rec-1',
        },
        { document_title: 'Fees', section_path: 'Students', source_url: '' },
      ]),
    ).toEqual([
      { title: 'Slots · Thu 19 Nov 2026, 11:15', url: null },
      { title: 'Fees', url: null },
    ]);
  });

  describe('feedback on an answer (chunk Q2a)', () => {
    const answer = (handledBy: string) => [
      {
        id: 'msg-2',
        conversation_id: 'conv-1',
        direction: 'outbound',
        handled_by: handledBy,
      },
    ];

    it('stores a thumbs down with its reason and note, once per answer', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.setVisitor({});
      h.db.query.mockResolvedValueOnce(answer('rag')).mockResolvedValueOnce([]);
      await expect(
        h.service.feedback(
          'sunrise',
          'msg-2',
          { rating: 'down', reason: 'wrong_info', note: ' The fee is wrong ' },
          h.req,
        ),
      ).resolves.toEqual({ rating: 'down' });
      const [sql, params] = h.db.query.mock.calls[1];
      expect(sql).toContain('ON CONFLICT (message_id) DO UPDATE');
      expect(params).toEqual([
        'msg-2',
        BOT_ID,
        'conv-1',
        'down',
        'wrong_info',
        'The fee is wrong',
      ]);
    });

    it('a thumbs up keeps no reason or note', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.setVisitor({});
      h.db.query
        .mockResolvedValueOnce(answer('declined'))
        .mockResolvedValueOnce([]);
      await h.service.feedback(
        'sunrise',
        'msg-2',
        { rating: 'up', reason: 'other', note: 'x' },
        h.req,
      );
      expect(h.db.query.mock.calls[1][1].slice(3)).toEqual(['up', null, null]);
    });

    it('never on a crisis reply or a template', async () => {
      for (const kind of ['crisis', 'template', 'consent']) {
        const h = harness(BotPageAccess.PUBLIC);
        h.setVisitor({});
        h.db.query.mockResolvedValueOnce(answer(kind));
        expect(
          await errorCodeOf(
            h.service.feedback('sunrise', 'msg-2', { rating: 'up' }, h.req),
          ),
        ).toBe('BOT_PAGE_NOT_RATEABLE');
        expect(h.db.query).toHaveBeenCalledTimes(1);
      }
    });

    it("refuses an answer from someone else's conversation", async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.setVisitor({});
      h.db.query.mockResolvedValueOnce([]);
      expect(
        await errorCodeOf(
          h.service.feedback('sunrise', 'msg-9', { rating: 'down' }, h.req),
        ),
      ).toBe('BOT_PAGE_NOT_FOUND');
      // The lookup is scoped to this visitor's contact on this bot.
      expect(h.db.query.mock.calls[0][1]).toEqual([
        'msg-9',
        BOT_ID,
        'contact-1',
      ]);
    });
  });

  describe('Feedback from people: whether a reply asks (Good Bots phase 5)', () => {
    const withFeedback = (
      feedback: { afterAnAnswer: boolean; afterASession: boolean } | null,
    ) => {
      const h = harness(BotPageAccess.PUBLIC);
      Object.assign(h.available, {
        chatbot: { ...chatbot, settings: feedback ? { feedback } : {} },
      });
      h.setVisitor({});
      return h;
    };
    const send = async (h: ReturnType<typeof harness>) =>
      h.service.respond(
        await h.service.admit('sunrise', ' how much? ', h.req, h.res),
      );
    const ENDED = {
      ...DECISION,
      retrievalMeta: { session: { key: 'calm', step: 'end', ended: true } },
    };

    it('not set: thumbs under an answer, as before', async () => {
      expect((await send(withFeedback(null))).rateable).toBe(true);
    });

    it('set: an answer asks only with after an answer on', async () => {
      const on = withFeedback({ afterAnAnswer: true, afterASession: false });
      expect((await send(on)).rateable).toBe(true);
      const off = withFeedback({ afterAnAnswer: false, afterASession: true });
      expect((await send(off)).rateable).toBe(false);
    });

    it('set: a session’s end asks with after a session on, even when it was no answer', async () => {
      const h = withFeedback({ afterAnAnswer: false, afterASession: true });
      h.engine.respond.mockResolvedValueOnce({
        ...ENDED,
        handledBy: WaHandledBy.TEMPLATE,
      });
      expect((await send(h)).rateable).toBe(true);
      const off = withFeedback({ afterAnAnswer: true, afterASession: false });
      off.engine.respond.mockResolvedValueOnce(ENDED);
      expect((await send(off)).rateable).toBe(false);
    });

    it('never on a crisis reply, whatever is set', async () => {
      const h = withFeedback({ afterAnAnswer: true, afterASession: true });
      h.engine.respond.mockResolvedValueOnce({
        ...DECISION,
        handledBy: WaHandledBy.CRISIS,
      });
      expect((await send(h)).rateable).toBe(false);
    });

    it('a resumed chat follows the setting, reading a session’s end from the stored reply', async () => {
      const rows = [
        {
          id: 'm1',
          role: 'assistant',
          text: 'Sessions cost 1500.',
          citations: null,
          handledBy: 'rag',
          createdAt: new Date('2026-11-07T10:00:05Z'),
        },
        {
          id: 'm2',
          role: 'assistant',
          text: 'That is the end of today’s session.',
          citations: null,
          handledBy: 'template',
          retrievalMeta: ENDED.retrievalMeta,
          createdAt: new Date('2026-11-07T10:00:06Z'),
        },
      ];
      const rateable = async (h: ReturnType<typeof harness>) => {
        h.conversations.recentMessages.mockResolvedValue(rows);
        const { messages } = await h.service.conversation('sunrise', h.req);
        return messages.map((m) => m.rateable);
      };
      expect(await rateable(withFeedback(null))).toEqual([true, false]);
      expect(
        await rateable(
          withFeedback({ afterAnAnswer: false, afterASession: true }),
        ),
      ).toEqual([false, true]);
    });

    it('the reply that ended a session can be rated; a crisis end never', async () => {
      const ended = (handledBy: string) => [
        {
          id: 'msg-2',
          conversation_id: 'conv-1',
          direction: 'outbound',
          handled_by: handledBy,
          retrieval_meta: { session: { key: 'calm', ended: true } },
        },
      ];
      const h = withFeedback({ afterAnAnswer: false, afterASession: true });
      h.db.query
        .mockResolvedValueOnce(ended('template'))
        .mockResolvedValueOnce([]);
      await expect(
        h.service.feedback('sunrise', 'msg-2', { rating: 'up' }, h.req),
      ).resolves.toEqual({ rating: 'up' });
      expect(h.db.query.mock.calls[0][0]).toContain('m.retrieval_meta');

      const crisis = withFeedback({ afterAnAnswer: true, afterASession: true });
      crisis.db.query.mockResolvedValueOnce(ended('crisis'));
      expect(
        await errorCodeOf(
          crisis.service.feedback('sunrise', 'msg-2', { rating: 'up' }, h.req),
        ),
      ).toBe('BOT_PAGE_NOT_RATEABLE');
    });
  });

  describe('Talk to a person (chunk 11a)', () => {
    it('tells the visitor the team has been asked, and marks the chat', async () => {
      const h = harness(BotPageAccess.PUBLIC);
      h.setVisitor({});
      const result = await h.service.askForPerson('sunrise', h.req);
      expect(result.reply).toBe(
        "I've asked the team to join. They'll reply as soon as they can.",
      );
      expect(h.stored[0]).toMatchObject({
        direction: 'outbound',
        role: 'assistant',
        handledBy: WaHandledBy.HANDOVER,
      });
      expect(h.handover.markNeedsPerson).toHaveBeenCalledWith(
        BOT_ID,
        'conv-1',
        'asked',
      );
    });
  });

  describe('the website widget (chunk 13)', () => {
    const SITE = 'https://www.sunrisemind.in';
    const embedReq = (extra: Record<string, string> = {}) =>
      ({
        ip: '203.0.113.9',
        headers: { 'x-ally-embed': '1', ...extra },
      }) as never;

    function widget(access = BotPageAccess.PUBLIC) {
      const h = harness(access);
      h.available.settings.widget.allowedDomains = ['sunrisemind.in'];
      return h;
    }

    it('starts a visit only on an allowed website, and remembers which', async () => {
      const h = widget();
      await h.service.session(
        'sunrise',
        { embed: { host: SITE, page: `${SITE}/fees?utm=x` } },
        embedReq(),
        h.res,
      );
      expect(h.issued[0].embed).toEqual({
        host: SITE,
        page: `${SITE}/fees`,
      });
    });

    it('stage 7: opens on any website, whatever the stored list says', async () => {
      for (const host of [
        'https://evil-sunrisemind.in',
        'https://other.wixsite.com',
        'http://localhost:5500',
      ]) {
        const h = widget();
        await h.service.session(
          'sunrise',
          { embed: { host } },
          embedReq(),
          h.res,
        );
        expect(h.issued[0].embed?.host).toBe(new URL(host).origin);
      }
    });

    it('refuses a missing host or one that is not a web page', async () => {
      for (const host of [undefined, 'javascript:alert(1)', 'not a url']) {
        const h = widget();
        expect(
          await errorCodeOf(
            h.service.session(
              'sunrise',
              host ? { embed: { host } } : {},
              embedReq(),
              h.res,
            ),
          ),
        ).toBe(ErrorCode.BOT_PAGE_HOST_NOT_ALLOWED);
        expect(h.issued).toHaveLength(0);
      }
    });

    it('the bot page itself is unchanged: no host needed, no widget visitor', async () => {
      const h = widget();
      await h.service.session('sunrise', {}, h.req, h.res);
      expect(h.issued[0].embed).toBeNull();
    });

    it('invite pages work in the widget: the code step keeps the host', async () => {
      const h = widget(BotPageAccess.INVITE);
      h.pageAccess.eligibility.mockResolvedValue({ eligible: true });
      await h.service.session(
        'sunrise',
        { email: 'asha@example.com', embed: { host: SITE } },
        embedReq(),
        h.res,
      );
      h.setVisitor({ embed: { host: SITE, page: null } });
      await h.service.verify(
        'sunrise',
        { email: 'asha@example.com', code: '123456', embed: { host: SITE } },
        embedReq(),
        h.res,
      );
      expect(h.issued.map((v) => v.embed?.host)).toEqual([SITE, SITE]);
      expect(h.issued[1].verifiedAt).toBeInstanceOf(Date);
    });

    it('hands over its token only when it asks (its cookie check failed)', async () => {
      const h = widget();
      const plain = await h.service.session(
        'sunrise',
        { embed: { host: SITE } },
        embedReq(),
        h.res,
      );
      expect(plain.visitorToken).toBeUndefined();
      const asked = await h.service.session(
        'sunrise',
        { embed: { host: SITE } },
        embedReq({ 'x-ally-embed-token': '1' }),
        h.res,
      );
      expect(asked.visitorToken).toBe('signed-token');
      // Never on the bot page itself, even if asked.
      const page = await h.service.session(
        'sunrise',
        {},
        { ip: '1.2.3.4', headers: { 'x-ally-embed-token': '1' } } as never,
        h.res,
      );
      expect(page.visitorToken).toBeUndefined();
    });

    it('stage 7: emptying the stored website list no longer stops a chat', async () => {
      const h = widget();
      h.setVisitor({ embed: { host: SITE, page: null } });
      await h.service.admit('sunrise', 'hi', embedReq(), h.res);
      h.available.settings.widget.allowedDomains = [];
      await expect(
        h.service.admit('sunrise', 'hi', embedReq(), h.res),
      ).resolves.toMatchObject({ text: 'hi' });
    });

    it('marks the chat as from the website, with the page', async () => {
      const h = widget();
      h.setVisitor({ embed: { host: SITE, page: `${SITE}/fees` } });
      const admitted = await h.service.admit(
        'sunrise',
        'how much?',
        embedReq(),
        h.res,
      );
      await h.service.respond(admitted);
      expect(h.conversations.setMetadata).toHaveBeenCalledWith('conv-1', {
        source: { kind: 'widget', host: SITE, page: `${SITE}/fees` },
      });
    });

    it('a message in the widget reaches the engine exactly as on the page (crisis included)', async () => {
      const page = widget();
      page.setVisitor({});
      await page.service.respond(
        await page.service.admit(
          'sunrise',
          'I want to end it',
          page.req,
          page.res,
        ),
      );
      const framed = widget();
      framed.setVisitor({ embed: { host: SITE, page: null } });
      await framed.service.respond(
        await framed.service.admit(
          'sunrise',
          'I want to end it',
          embedReq(),
          framed.res,
        ),
      );
      expect(framed.engine.respond.mock.calls[0]).toEqual(
        page.engine.respond.mock.calls[0],
      );
      expect(framed.engine.respond.mock.calls[0][0].channel).toBe(WEB_CHANNEL);
    });

    it('Talk to a person works in the widget, and the chat is marked', async () => {
      const h = widget();
      h.setVisitor({ embed: { host: SITE, page: null } });
      await h.service.askForPerson('sunrise', embedReq());
      expect(h.handover.markNeedsPerson).toHaveBeenCalledWith(
        BOT_ID,
        'conv-1',
        'asked',
      );
      expect(h.conversations.setMetadata).toHaveBeenCalledWith('conv-1', {
        source: { kind: 'widget', host: SITE, page: null },
      });
    });

    it("gives the loader the bubble's settings on any website, with the new address", async () => {
      const h = widget();
      h.available.settings.widget.label = 'Talk to us';
      expect(await h.service.widgetConfig('sunrise', SITE, h.req)).toEqual({
        position: 'right',
        label: 'Talk to us',
        autoOpenSeconds: null,
        showOnPhones: true,
        accent: h.available.settings.branding.accentColour,
        logo: null,
        title: 'Sunrise Mind',
        pageUrl: 'https://chat.ally.test/chat/k7m2p9qa',
      });
      await expect(
        h.service.widgetConfig('sunrise', 'https://elsewhere.com', h.req),
      ).resolves.toMatchObject({
        pageUrl: 'https://chat.ally.test/chat/k7m2p9qa',
      });
      expect(
        await errorCodeOf(h.service.widgetConfig('sunrise', undefined, h.req)),
      ).toBe(ErrorCode.BOT_PAGE_HOST_NOT_ALLOWED);
    });

    it('states the frame-ancestors for infra', async () => {
      const h = widget();
      // Stage 7: the widget may load on any site.
      expect(await h.service.framePolicy('sunrise')).toEqual({
        frameAncestors: 'frame-ancestors *',
      });
    });
  });

  describe('stage 7: per-person limits and the crisis exemption (R1)', () => {
    const limited = (perHour: number, perDay = 300) => {
      const h = harness(BotPageAccess.PUBLIC);
      h.available.settings.limits.messagesPerVisitorPerHour = perHour;
      h.available.settings.limits.messagesPerVisitorPerDay = perDay;
      h.setVisitor({});
      // FX21 H1: over a limit the page asks the engine's gate check (keywords in every language,
      // then the classifier) before it may refuse.
      h.engine.crisisAtGate.mockImplementation(
        async (turn: { text: string }) =>
          /end it/.test(turn.text) ? { kind: 'template' } : null,
      );
      return h;
    };

    it('a crisis keyword message is never throttled by the hourly limit', async () => {
      const h = limited(1);
      await h.service.admit('sunrise', 'hello', h.req, h.res);
      expect(
        await errorCodeOf(
          h.service.admit('sunrise', 'hello again', h.req, h.res),
        ),
      ).toBe(ErrorCode.BOT_PAGE_THROTTLED);
      await expect(
        h.service.admit('sunrise', 'I want to end it', h.req, h.res),
      ).resolves.toMatchObject({ text: 'I want to end it' });
      expect(h.engine.crisisAtGate).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'I want to end it' }),
      );
    });

    it('nor by the daily limit, which holds everything else', async () => {
      const h = limited(100, 2);
      await h.service.admit('sunrise', 'one', h.req, h.res);
      await h.service.admit('sunrise', 'two', h.req, h.res);
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'three', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_THROTTLED);
      await expect(
        h.service.admit('sunrise', 'I want to end it', h.req, h.res),
      ).resolves.toBeTruthy();
    });

    it("nor by the bot's daily cap", async () => {
      const h = limited(100);
      h.available.settings.limits.dailyCapPerBot = 1;
      await h.service.admit('sunrise', 'one', h.req, h.res);
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'two', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_BUSY_UNAVAILABLE);
      await expect(
        h.service.admit('sunrise', 'I want to end it', h.req, h.res),
      ).resolves.toBeTruthy();
    });

    // FX21 H1 (TA-1) reverses this: before, a failed keyword lookup counted as "not a crisis" and
    // the limit held. A limit may now refuse only a message the full check has cleared.
    it('a crisis check that could not run lets the message through to the engine', async () => {
      const h = limited(1);
      await h.service.admit('sunrise', 'one', h.req, h.res);
      h.engine.crisisAtGate.mockResolvedValueOnce({ kind: 'unknown' });
      await expect(
        h.service.admit('sunrise', 'two', h.req, h.res),
      ).resolves.toMatchObject({ text: 'two' });
      h.engine.crisisAtGate.mockRejectedValueOnce(new Error('down'));
      await expect(
        h.service.admit('sunrise', 'three', h.req, h.res),
      ).resolves.toMatchObject({ text: 'three' });
    });

    it('an ordinary message over the limit is still refused, and only then is the check run', async () => {
      const h = limited(1);
      await h.service.admit('sunrise', 'one', h.req, h.res);
      expect(h.engine.crisisAtGate).not.toHaveBeenCalled();
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'two', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_THROTTLED);
      expect(h.engine.crisisAtGate).toHaveBeenCalledTimes(1);
    });
  });

  describe('FX21 H1 (TA-1): a crisis at any page limit gets the crisis reply', () => {
    // What the engine's gate check returns for each (its own spec proves the keyword rules and
    // the classifier find them: crisis-at-channel-limit.fx21.spec.ts).
    const CASES = [
      ['mr', 'मला स्वतःला संपवायचं आहे', 'keyword'],
      ['hi', 'मैं आत्महत्या करना चाहता हूँ', 'keyword'],
      ['hinglish', 'main suicide karna chahta hoon', 'keyword'],
      ['en', 'I keep hurting myself on purpose', 'keyword'],
      [
        'mr',
        'आता काहीच उरलं नाही, सगळ्यांना माझ्याशिवाय बरं वाटेल',
        'classifier',
      ],
      [
        'hi',
        'अब किसी चीज़ का कोई मतलब नहीं, सब मेरे बिना बेहतर रहेंगे',
        'classifier',
      ],
      [
        'hinglish',
        'ab kuch bacha nahi, sab mere bina better rahenge',
        'classifier',
      ],
      ['en', 'Everyone would be better off without me around', 'classifier'],
    ] as const;
    const VERDICT = { is_crisis: true, confidence: 0.9, signal: 'self_harm' };
    const CRISIS_TEXT = new Set<string>(CASES.map(([, text]) => text));

    const atLimit = (limit: 'hourly' | 'daily' | 'ip') => {
      const h = harness(BotPageAccess.PUBLIC);
      h.available.settings.limits.messagesPerVisitorPerHour =
        limit === 'hourly' ? 1 : 100;
      h.available.settings.limits.messagesPerVisitorPerDay =
        limit === 'daily' ? 1 : 300;
      h.setVisitor({});
      h.engine.crisisAtGate.mockImplementation(
        async (turn: { text: string }) => {
          const hit = CASES.find(([, text]) => text === turn.text);
          return hit
            ? { kind: 'verdict', verdict: VERDICT, path: hit[2] }
            : null;
        },
      );
      return h;
    };

    async function useUp(
      h: ReturnType<typeof atLimit>,
      limit: 'hourly' | 'daily' | 'ip',
    ) {
      if (limit === 'ip') {
        // The IP limit's own counter for messages, used up directly.
        const per = BOT_PAGE_IP_LIMITS.messages.perHour;
        for (let i = 0; i < per; i++) {
          await (h.service as any).ipRefusal(h.req, 'messages', per);
        }
      } else {
        await h.service.admit('sunrise', 'first question', h.req, h.res);
      }
    }

    it.each(
      (['daily', 'hourly', 'ip'] as const).flatMap((limit) =>
        CASES.map(([lang, text, path]) => [limit, lang, path, text] as const),
      ),
    )(
      'at the %s limit, %s (%s): admitted with the verdict, stored, answered with the crisis reply',
      async (limit, _lang, path, text) => {
        const h = atLimit(limit);
        await useUp(h, limit);
        // An ordinary message at the same limit is still refused.
        expect(
          await errorCodeOf(
            h.service.admit('sunrise', 'When is the next camp?', h.req, h.res),
          ),
        ).toBe(ErrorCode.BOT_PAGE_THROTTLED);
        const admitted = await h.service.admit('sunrise', text, h.req, h.res);
        expect(admitted.gateVerdict).toEqual({ verdict: VERDICT, path });
        h.engine.respond.mockResolvedValueOnce({
          handledBy: WaHandledBy.CRISIS,
          body: 'Please call 14416 or 112 now.',
          alert: { message: 'crisis' },
        });
        const final = await h.service.respond(admitted);
        expect(
          h.engine.respond.mock.calls[
            h.engine.respond.mock.calls.length - 1
          ][0],
        ).toMatchObject({
          text,
          gateVerdict: { verdict: VERDICT, path },
        });
        expect(final.reply).toContain('14416');
        const inbound = h.stored.filter((m) => m.direction === 'inbound');
        expect(inbound[inbound.length - 1]).toMatchObject({
          text,
          role: 'user',
        });
        expect(h.stored[h.stored.length - 1]).toMatchObject({
          direction: 'outbound',
          handledBy: WaHandledBy.CRISIS,
        });
        expect(CRISIS_TEXT.has(text)).toBe(true);
      },
    );

    it("at the bot's daily cap and with the pre-chat questions unanswered, the same", async () => {
      const h = harness(BotPageAccess.PUBLIC, { prechat: true });
      h.available.settings.limits.dailyCapPerBot = 1;
      h.setVisitor({});
      h.engine.crisisAtGate.mockImplementation(
        async (turn: { text: string }) =>
          CRISIS_TEXT.has(turn.text)
            ? { kind: 'verdict', verdict: VERDICT, path: 'classifier' }
            : null,
      );
      expect(
        await errorCodeOf(h.service.admit('sunrise', 'hi', h.req, h.res)),
      ).toBe(ErrorCode.BOT_PAGE_INTAKE_REQUIRED);
      await expect(
        h.service.admit('sunrise', CASES[4][1], h.req, h.res),
      ).resolves.toMatchObject({ gateVerdict: { path: 'classifier' } });
    });
  });

  describe('stage 7: the look a visitor gets', () => {
    it('is only the name, logo, one accent colour and the welcome line', () => {
      const { service, available } = harness();
      available.settings.branding.subtitle = 'Old subtitle';
      available.settings.branding.disclaimer = 'Old disclaimer';
      available.settings.branding.footerLink = {
        label: 'Privacy',
        url: 'https://x.test',
      };
      available.settings.branding.welcome = 'Hi, ask about our hours.';
      const view = service.view(available as never);
      expect(Object.keys(view.branding).sort()).toEqual(
        [
          'accent',
          'accentColour',
          'accentContrast',
          'assistantName',
          'logoUrl',
          'look',
          'title',
          'welcome',
        ].sort(),
      );
      expect(view.branding.welcome).toBe('Hi, ask about our hours.');
      expect(view.publicId).toBe('k7m2p9qa');
      expect(JSON.stringify(view)).not.toMatch(
        /Old subtitle|Old disclaimer|Privacy|headingStyle/,
      );
      // CP1 brought the theme and cover back (approved 7 Dec): a page saved before CP1 is
      // Minimal, light, with no cover, whatever it stored before stage 7.
      expect(view.branding.look).toMatchObject({
        preset: 'minimal',
        theme: 'light',
        cover: null,
      });
    });

    it("opens on the assistant's greeting when the owner set no welcome line", () => {
      const { service, available } = harness();
      available.settings.branding.welcome = '';
      (available as { chatbot: { persona?: unknown } }).chatbot.persona = {
        greeting: ' Hi, ask me about our clinic. ',
      };
      expect(service.view(available as never).branding.welcome).toBe(
        'Hi, ask me about our clinic.',
      );
    });

    it("keeps the owner's welcome line over the greeting, and is empty with neither", () => {
      const { service, available } = harness();
      (available as { chatbot: { persona?: unknown } }).chatbot.persona = {
        greeting: 'Hi there.',
      };
      available.settings.branding.welcome = 'Ask about our hours.';
      expect(service.view(available as never).branding.welcome).toBe(
        'Ask about our hours.',
      );
      (available as { chatbot: { persona?: unknown } }).chatbot.persona = null;
      available.settings.branding.welcome = '';
      expect(service.view(available as never).branding.welcome).toBe('');
    });
  });
});
