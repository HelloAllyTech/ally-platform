import { MemoryService } from '../memory.service';

const BOT = 'bot-1';
const CONTACT = '7a9c1a52-2222-4a8e-9a0c-1b2c3d4e5f61';

/**
 * FX20 J (T20-18, TR-25): "Forget this person" answered `{"forgotten":0}` and kept the name on a
 * bot with memory off. It clears the name (and stops it filling back) and everything memory holds,
 * whether memory is on or off: memory being off never decides what is forgotten.
 */
describe('Forget this person (FX20 J)', () => {
  const setup = (opts: { name: string | null; lines: number }) => {
    const contact = {
      display_name: opts.name,
      name_forgotten_at: null as Date | null,
    };
    let lines = opts.lines;
    const sqls: string[] = [];
    const query = jest.fn(async (sql: string) => {
      sqls.push(sql);
      if (/FROM chatbots/.test(sql)) {
        // Memory is off: nothing in forgetting may depend on it.
        return [{ id: BOT, settings: { memory: { on: false } } }];
      }
      if (/SELECT 1 FROM chatbot_contacts/.test(sql)) {
        return contact.display_name ? [{ '?column?': 1 }] : [];
      }
      if (/UPDATE chatbot_contacts\s+SET display_name = NULL/.test(sql)) {
        contact.display_name = null;
        contact.name_forgotten_at = new Date();
        return [[{ id: CONTACT }], 1];
      }
      if (/DELETE FROM memory_entries/.test(sql)) {
        const gone = Array.from({ length: lines }, (_, i) => ({ id: `l${i}` }));
        lines = 0;
        return [gone, gone.length];
      }
      if (/UPDATE chatbot_conversations/.test(sql)) {
        return [[{ id: 'conv-1' }], 1];
      }
      return [];
    });
    const redis = { del: jest.fn(async () => 1) };
    const memory = new MemoryService(
      { query } as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      redis as never,
    );
    return { memory, contact, redis, sqls };
  };

  it('with memory off, clears the name and says so', async () => {
    const h = setup({ name: 'Ramesh Patil', lines: 0 });
    await expect(h.memory.forgetPerson(BOT, CONTACT)).resolves.toEqual({
      lines: 0,
      name: true,
      summaries: 1,
    });
    expect(h.contact.display_name).toBeNull();
    // Nothing fills it back until they give it again (as "forget my name").
    expect(h.contact.name_forgotten_at).toBeInstanceOf(Date);
    expect(h.sqls.some((sql) => /FROM chatbots/.test(sql))).toBe(false);
  });

  it('with lines, the lines, the held lines and the name all go', async () => {
    const h = setup({ name: 'Ramesh Patil', lines: 3 });
    const gone = await h.memory.forgetPerson(BOT, CONTACT);
    expect(gone).toMatchObject({ lines: 3, name: true });
    expect(h.contact.display_name).toBeNull();
    expect(h.redis.del).toHaveBeenCalledWith(`memory:held:${BOT}:${CONTACT}`);
  });

  it('a person with no name: nothing claimed', async () => {
    const h = setup({ name: null, lines: 0 });
    await expect(h.memory.forgetPerson(BOT, CONTACT)).resolves.toMatchObject({
      name: false,
    });
  });
});
