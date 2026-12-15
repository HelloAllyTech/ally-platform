import { MemoryService } from '../memory.service';

const BOT = 'bot-1';
const CONTACT = '7a9c1a52-2222-4a8e-9a0c-1b2c3d4e5f61';
const CONV = '8b9c1a52-3333-4a8e-9a0c-1b2c3d4e5f62';
const chatbot = {
  id: BOT,
  settings: { memory: { on: true } },
  safetyPack: null,
};
const run = {
  contactId: CONTACT,
  conversationId: CONV,
  sourceMessageId: 'msg-1',
  runId: 'run-1',
  writes: [
    {
      op: 'add' as const,
      section: 'preferences' as const,
      text: 'Only comes on Sundays',
    },
  ],
  refs: {},
};

/**
 * FIX-14DEC (P1, Pustak Pitara): "please remember I only come on Sundays" before the consent
 * question was answered: the line waits for the answer instead of being dropped.
 */
describe('lines waiting for the consent answer', () => {
  const setup = (state: string) => {
    const store = new Map<string, string>();
    const redis = {
      get: jest.fn(async (k: string) => store.get(k) ?? null),
      set: jest.fn(async (k: string, v: string) => void store.set(k, v)),
      del: jest.fn(async (k: string) => Number(store.delete(k))),
    };
    const query = jest.fn(async (sql: string) =>
      /FROM chatbots WHERE id/.test(sql) ? [chatbot] : [{ ok: 1 }],
    );
    const transaction = jest.fn(async () => undefined);
    const consent = {
      stateFor: jest.fn().mockResolvedValue({ state }),
      isGranted: jest.fn().mockResolvedValue(state === 'granted'),
    };
    const memory = new MemoryService(
      { query, transaction } as never,
      {} as never,
      {} as never,
      undefined,
      consent as never,
      redis as never,
    );
    return { memory, store, redis, consent, transaction };
  };

  it('asked and not yet answered: held, nothing written', async () => {
    const h = setup('asked');
    const out = await h.memory.apply(chatbot, run);
    expect(out.held).toBe(1);
    expect(out.added).toBe(0);
    expect(h.transaction).not.toHaveBeenCalled();
    expect(
      JSON.parse(h.store.get(`memory:held:${BOT}:${CONTACT}`)!),
    ).toMatchObject({
      conversationId: CONV,
      writes: [{ op: 'add', text: 'Only comes on Sundays' }],
    });
  });

  it('a yes writes what was held, through the same checks; a no drops it', async () => {
    const h = setup('asked');
    await h.memory.apply(chatbot, run);
    h.consent.stateFor.mockResolvedValue({ state: 'granted' });
    h.consent.isGranted.mockResolvedValue(true);
    await h.memory.releaseHeld(BOT, CONTACT, 'granted');
    expect(h.transaction).toHaveBeenCalledTimes(1);
    expect(h.store.size).toBe(0);

    const no = setup('asked');
    await no.memory.apply(chatbot, run);
    expect(await no.memory.releaseHeld(BOT, CONTACT, 'declined')).toBeNull();
    expect(no.transaction).not.toHaveBeenCalled();
    expect(no.store.size).toBe(0);
  });

  it('after a no, nothing is held', async () => {
    const h = setup('declined');
    const out = await h.memory.apply(chatbot, run);
    expect(out.held).toBeUndefined();
    expect(out.refused).toBe(1);
    expect(h.store.size).toBe(0);
  });

  it('"forget me" drops what was held', async () => {
    const h = setup('asked');
    await h.memory.apply(chatbot, run);
    await h.memory.forgetPerson(BOT, CONTACT);
    expect(h.store.size).toBe(0);
  });
});
