import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { whatsappInteractiveFits } from '../../../whatsapp/type/whatsapp-provider.interface';
import { FEEDBACK_UPSERT } from '../../bot-page/answer-feedback.sql';
import {
  appConfig,
  BOT_A,
  CONV_A,
} from '../../agent-tools/test/agent-tools.fakes';
import { FEEDBACK_ASK } from '../action-copy';
import { ActionPartsService, type ReplyParts } from '../action-parts.service';
import { ActionTokenService } from '../action-token.service';
import { ActionsService } from '../actions.service';
import { whatsappPreviewFor, whatsappReplyFor } from '../whatsapp-parts';

/**
 * Good Bots phase 5, Feedback from people on WhatsApp: "Was this helpful?" with Helpful and Not
 * helpful as two reply buttons, and the tap that rates the reply.
 */

const CONTACT = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';
const where = { chatbotId: BOT_A, conversationId: CONV_A, contactId: CONTACT };

const redis = () => {
  const store = new Map<string, string>();
  return {
    store,
    get: jest.fn(async (key: string) => store.get(key) ?? null),
    set: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    del: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    acquireLock: jest.fn(async (key: string) => {
      if (store.has(key)) return false;
      store.set(key, '1');
      return true;
    }),
  };
};

describe('ActionPartsService: Helpful and Not helpful (Good Bots phase 5)', () => {
  const setup = (rows: unknown[] = []) => {
    const r = redis();
    const tokens = new ActionTokenService(appConfig(), r as never);
    const db = {
      query: jest.fn(async (sql: string) =>
        /FROM tool_runs/.test(sql) ? rows : [{ settings: {} }],
      ),
    };
    const parts = new ActionPartsService(
      db as never,
      tokens,
      { getList: jest.fn() } as never,
      { current: jest.fn().mockResolvedValue(null) } as never,
    );
    return { parts, tokens };
  };
  const input = (overrides: Record<string, unknown> = {}) => ({
    ...where,
    runId: null,
    language: 'en' as const,
    suppressed: false,
    answered: true,
    rate: true,
    ...overrides,
  });

  it('asks with two buttons whose taps stand for the rating, in place of the starter questions', async () => {
    const { parts, tokens } = setup();
    const out = await parts.partsFor(
      input({ starters: ['Is it free?', 'Which languages?'] }),
    );
    expect(out.suggestions).toBeUndefined();
    expect(out.rate?.map((b) => [b.kind, b.label])).toEqual([
      ['rate', 'Helpful'],
      ['rate', 'Not helpful'],
    ]);
    const up = await tokens.redeem(out.rate![0].token, where);
    const down = await tokens.redeem(out.rate![1].token, where);
    expect(up).toMatchObject({
      ok: true,
      claims: { kind: 'rate', text: 'Helpful', rating: 'up' },
    });
    expect(down).toMatchObject({
      ok: true,
      claims: { kind: 'rate', text: 'Not helpful', rating: 'down' },
    });
  });

  it('in the reply’s language, every label within WhatsApp’s 20 characters', async () => {
    for (const language of ['en', 'hi', 'hi-latn'] as const) {
      const out = await setup().parts.partsFor(input({ language }));
      expect(out.rate?.map((b) => b.label)).toEqual([
        FEEDBACK_ASK[language].up,
        FEEDBACK_ASK[language].down,
      ]);
      expect(out.rate!.every((b) => b.label.length <= 20)).toBe(true);
    }
  });

  it('a session’s end with one button gets Helpful and Not helpful beside it', async () => {
    const ended = await setup().parts.partsFor(
      input({
        sessionChoices: { label: 'Check-in', options: ['Start again'] },
      }),
    );
    expect(ended.choices?.options.map((o) => o.label)).toEqual([
      'Start again',
      FEEDBACK_ASK.en.up,
      FEEDBACK_ASK.en.down,
    ]);
    expect(ended.rate).toHaveLength(2);
    const reply = whatsappReplyFor('Well done.', ended, 'en');
    expect(reply.interactive?.type).toBe('button');
    expect(reply.text).toContain(FEEDBACK_ASK.en.question);
  });

  it('a session’s own buttons, a card or a lookup’s chips keep their place, with no rating', async () => {
    const session = await setup().parts.partsFor(
      input({
        sessionChoices: { label: 'Check-in', options: ['Yes', 'Not yet'] },
      }),
    );
    expect(session.rate).toBeUndefined();
    expect(session.choices?.options.map((o) => o.label)).toEqual([
      'Yes',
      'Not yet',
    ]);
    const lookup = await setup([
      {
        tool: 'find_events',
        status: 'ok',
        error_code: null,
        result: {
          list: { key: 'events', name: 'Events' },
          passages: [
            { record_id: 'e1', record_title: 'Sun 29 Nov 2026, 10:00' },
            { record_id: 'e2', record_title: 'Sun 29 Nov 2026, 11:00' },
          ],
        },
      },
    ]).parts.partsFor(input({ runId: 'run-1' }));
    expect(lookup.rate).toBeUndefined();
    expect(lookup.choices?.options).toHaveLength(2);
  });

  it('nothing on a suppressed reply, or when the bot doesn’t ask', async () => {
    expect(await setup().parts.partsFor(input({ suppressed: true }))).toEqual(
      {},
    );
    const off = await setup().parts.partsFor(
      input({ rate: false, starters: ['Is it free?'] }),
    );
    expect(off.rate).toBeUndefined();
    expect(off.suggestions?.map((s) => s.label)).toEqual(['Is it free?']);
  });
});

describe('whatsappReplyFor: the question above its two reply buttons (Good Bots phase 5)', () => {
  const rate: ReplyParts = {
    rate: [
      { kind: 'rate', label: 'Helpful', token: 'u.p' },
      { kind: 'rate', label: 'Not helpful', token: 'd.n' },
    ],
  };

  it('asks "Was this helpful?" in the body, with Helpful and Not helpful as reply buttons', () => {
    const out = whatsappReplyFor('The helpline is open 9 to 5.', rate, 'en');
    expect(out.text).toBe('The helpline is open 9 to 5.\n\nWas this helpful?');
    expect(out.interactive).toEqual({
      type: 'button',
      body: out.text,
      buttons: [
        { id: 'u.p', title: 'Helpful' },
        { id: 'd.n', title: 'Not helpful' },
      ],
    });
    expect(whatsappInteractiveFits(out.interactive!)).toBe(true);
  });

  it('falls back to numbered text with the question still in it', () => {
    const out = whatsappReplyFor('x'.repeat(1100), rate, 'hi');
    expect(out.interactive).toBeNull();
    expect(out.numbered?.text).toMatch(
      /क्या यह मददगार था\?\n\nनंबर लिखकर जवाब दें:\n1\. Helpful\n2\. Not helpful$/,
    );
    expect(out.numbered?.tokens).toEqual(['u.p', 'd.n']);
  });

  it('Try it’s WhatsApp view shows the same question and buttons', () => {
    const view = whatsappPreviewFor('It is free.', rate, 'en');
    expect(view).toMatchObject({
      kind: 'buttons',
      text: 'It is free.\n\nWas this helpful?',
      buttons: [
        { title: 'Helpful', token: 'u.p' },
        { title: 'Not helpful', token: 'd.n' },
      ],
    });
  });

  it('asks nothing on a reply without rating buttons', () => {
    const out = whatsappReplyFor(
      'Pick one:',
      { suggestions: [{ kind: 'ask', label: 'Is it free?', token: 'a.b' }] },
      'en',
    );
    expect(out.text).toBe('Pick one:');
  });
});

describe('ActionsService.perform: a rating tap (Good Bots phase 5)', () => {
  const ANSWER_ROW = {
    id: 'm-answer',
    handled_by: WaHandledBy.RAG,
    retrieval_meta: null,
  };

  const setup = (rows: unknown[] = [ANSWER_ROW]) => {
    const db = {
      query: jest.fn<Promise<unknown[]>, [string, unknown[]?]>(async (sql) =>
        /FROM chatbot_messages/.test(sql) ? rows : [],
      ),
    };
    const service = new ActionsService(
      {} as never,
      {} as never,
      {} as never,
      undefined,
      db as never,
    );
    return { service, db };
  };
  const turn = (
    rating: 'up' | 'down',
    overrides: Record<string, unknown> = {},
  ) => {
    const text = rating === 'up' ? 'Helpful' : 'Not helpful';
    return {
      chatbot: {
        id: BOT_A,
        settings: { feedback: { afterAnAnswer: true, afterASession: false } },
      },
      conversationId: CONV_A,
      contactId: CONTACT,
      channel: { type: 'whatsapp' },
      text,
      tap: {
        ok: true,
        firstUse: true,
        claims: { kind: 'rate', text, rating, ...where },
      },
      ...overrides,
    } as never;
  };
  const upserts = (db: { query: jest.Mock }) =>
    db.query.mock.calls.filter(([sql]) => sql === FEEDBACK_UPSERT);

  it('rates the latest reply that asked, as the chat page’s thumbs are stored, and thanks', async () => {
    const { service, db } = setup([
      // A library file sent after the reply: never what was rated.
      { id: 'm-media', handled_by: WaHandledBy.MEDIA, retrieval_meta: null },
      ANSWER_ROW,
    ]);
    const decision = await service.perform(turn('down'));
    expect(decision).toEqual({
      handledBy: WaHandledBy.TAP,
      body: 'Thanks, this helps the team improve it.',
    });
    expect(upserts(db)).toHaveLength(1);
    expect(upserts(db)[0][1]).toEqual([
      'm-answer',
      BOT_A,
      CONV_A,
      'down',
      null,
      null,
    ]);
    // Only this conversation's replies, on this bot.
    expect(db.query.mock.calls[0][1]).toEqual([CONV_A, BOT_A]);
  });

  it('rates a session’s end only when the bot asks after a session', async () => {
    const ended = {
      id: 'm-end',
      handled_by: WaHandledBy.RAG,
      retrieval_meta: { session: { key: 's', ended: true } },
    };
    const off = setup([ended]);
    await off.service.perform(turn('up'));
    expect(upserts(off.db)).toHaveLength(0);

    const on = setup([ended]);
    await on.service.perform(
      turn('up', {
        chatbot: {
          id: BOT_A,
          settings: {
            feedback: { afterAnAnswer: false, afterASession: true },
          },
        },
      }),
    );
    expect(upserts(on.db)[0][1][0]).toBe('m-end');
  });

  it('never rates a crisis reply', async () => {
    const { service, db } = setup([
      { id: 'm-crisis', handled_by: WaHandledBy.CRISIS, retrieval_meta: null },
    ]);
    const decision = await service.perform(turn('up'));
    expect(decision?.body).toBe('Thanks, this helps the team improve it.');
    expect(upserts(db)).toHaveLength(0);
  });

  it('in Try it saves nothing and still thanks, in the language of the button', async () => {
    const { service, db } = setup();
    const decision = await service.perform(
      turn('up', {
        conversationId: 'preview-1',
        contactId: null,
        channel: { type: 'test' },
        text: 'Madadgaar',
        tap: {
          ok: true,
          firstUse: true,
          claims: {
            kind: 'rate',
            text: 'Madadgaar',
            rating: 'up',
            chatbotId: BOT_A,
            conversationId: 'preview-1',
            contactId: null,
          },
        },
      }),
    );
    expect(decision?.body).toBe(FEEDBACK_ASK['hi-latn'].thanks);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('a second tap on the same button says it is already done', async () => {
    const { service, db } = setup();
    const again = turn('up') as unknown as {
      tap: { firstUse: boolean };
    };
    again.tap.firstUse = false;
    const decision = await service.perform(again as never);
    expect(decision?.body).toBe('That is already done.');
    expect(db.query).not.toHaveBeenCalled();
  });

  it('a failed save still thanks', async () => {
    const db = { query: jest.fn().mockRejectedValue(new Error('down')) };
    const service = new ActionsService(
      {} as never,
      {} as never,
      {} as never,
      undefined,
      db as never,
    );
    const decision = await service.perform(turn('up'));
    expect(decision?.body).toBe('Thanks, this helps the team improve it.');
  });
});
