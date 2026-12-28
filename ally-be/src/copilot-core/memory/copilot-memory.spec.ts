import {
  InMemoryCopilotMemory,
  checkMemoryLine,
  doneLine,
  headOf,
  withLine,
} from './copilot-memory';

describe('Copilot memory (AF1 §9)', () => {
  it('refuses a line with a phone number, an email or an identity number', () => {
    expect(checkMemoryLine('Call Anu on 98765 43210')).toEqual({
      ok: false,
      reason: 'personal_data',
    });
    expect(checkMemoryLine('Mail anu@example.org').ok).toBe(false);
    expect(checkMemoryLine('Aadhaar 2345 6789 0123').ok).toBe(false);
    expect(checkMemoryLine('   ').ok).toBe(false);
    expect(checkMemoryLine('x'.repeat(400))).toEqual({
      ok: false,
      reason: 'too_long',
    });
    expect(checkMemoryLine('Builder asked: one booking per person')).toEqual({
      ok: true,
      line: 'Builder asked: one booking per person',
    });
  });

  it('writes a done line with the part and the History id, never a value', () => {
    const at = new Date('2026-12-22T10:00:00Z');
    expect(
      doneLine({ at, label: 'Tone', receiptId: 'ev-1', staged: true }),
    ).toBe('2026-12-22: changed Tone, waiting to go live (History ev-1)');
    expect(
      doneLine({ at, label: 'Tone', receiptId: 'ev-2', undoes: 'ev-1' }),
    ).toBe('2026-12-22: undid a change to Tone (History ev-2)');
  });

  it('keeps the newest lines in the head and says how many are left out', () => {
    let body = '';
    for (let i = 0; i < 100; i++)
      body = withLine(body, `line ${i} ${'.'.repeat(40)}`);
    const head = headOf(body, 500);
    expect(head.length).toBeLessThanOrEqual(560);
    expect(head).toMatch(/^\(\d+ older lines; read_memory has them\)/);
    expect(head).toContain('line 99');
    expect(head).not.toContain('line 0 ');
  });

  it('keeps each run in memory, a revision per line, and refuses a bad line', async () => {
    const memory = new InMemoryCopilotMemory();
    const bot = { scope: 'bot' as const, chatbotId: 'b1' };
    const by = { kind: 'copilot' as const, reason: 'done' };
    expect((await memory.append(bot, 'first', by)).version).toBe(1);
    expect((await memory.append(bot, 'second', by)).version).toBe(2);
    expect((await memory.append(bot, 'ring 9876543210', by)).ok).toBe(false);
    const heads = await memory.heads({ chatbotId: 'b1', userId: 7 });
    expect(heads['NOTES.md']).toEqual({
      version: 2,
      head: '- first\n- second',
    });
    expect(heads['BUILDER.md']).toEqual({ version: 0, head: '' });
  });
});
