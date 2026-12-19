import {
  maskedConversation,
  parseSummary,
} from '../helpers/helper-summary.service';

describe('MESH5 summariser', () => {
  it('reads the chat masked: no phone, email or the person’s name', () => {
    const text = maskedConversation(
      [
        {
          role: 'user',
          text: 'Hi I am Ritu Sharma, call me on 98765 43210 or ritu@mail.com',
        },
        { role: 'assistant', text: 'Thanks. Someone will call you.' },
        { role: 'user', text: '[erased]' },
      ],
      ['Ritu Sharma'],
      new Date('2026-12-18T00:00:00Z'),
    );
    expect(text).not.toMatch(/Ritu|98765|ritu@mail\.com|\[erased\]/);
    expect(text.split('\n')).toHaveLength(2);
    expect(text).toMatch(/^Person: /);
  });

  it('keeps the end of a long chat', () => {
    const rows = Array.from({ length: 400 }, (_, i) => ({
      role: 'user',
      text: `message number ${'x'.repeat(40)} ${i}`,
    }));
    const text = maskedConversation(rows, []);
    expect(text.length).toBeLessThanOrEqual(12_000);
    expect(text.endsWith(' 399')).toBe(true);
  });

  it('reads only the fixed form', () => {
    expect(
      parseSummary(
        '{"summary":"Asked about fees.","asks":["fees",""],"open_items":[]}',
      ),
    ).toEqual({ summary: 'Asked about fees.', asks: ['fees'], open_items: [] });
    expect(parseSummary('{"asks":[]}')).toBeNull();
    expect(parseSummary('not json')).toBeNull();
  });
});
