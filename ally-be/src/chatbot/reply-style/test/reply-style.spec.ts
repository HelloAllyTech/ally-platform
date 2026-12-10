import {
  replyStyleLines,
  replyStyleMaxChars,
  replyStyleProblem,
  splitReply,
  splitsOnWhatsApp,
} from '../reply-style';

describe('Reply style (Good Bots phase 5)', () => {
  it('changes nothing until a part is set', () => {
    expect(replyStyleLines(undefined)).toBe('');
    expect(replyStyleLines({})).toBe('');
    expect(replyStyleMaxChars({}, 1400)).toBe(1400);
    expect(splitsOnWhatsApp({})).toBe(false);
  });

  it('tells the model how its replies read, part by part', () => {
    expect(
      replyStyleLines({
        length: 'short',
        layout: 'prose',
        emoji: false,
        readingLevel: 'simple',
      }),
    ).toBe(
      [
        'How your replies read:',
        'Keep replies short: two or three sentences.',
        'Write in plain sentences, without lists.',
        'Don’t use emoji.',
        'Use simple, everyday words and short sentences, as for someone reading in a second language.',
      ].join('\n'),
    );
    expect(replyStyleLines({ emoji: true })).toMatch(/may use an emoji/);
  });

  it('caps short and medium replies, never above the platform’s own cap', () => {
    expect(replyStyleMaxChars({ length: 'short' }, 1400)).toBe(500);
    expect(replyStyleMaxChars({ length: 'medium' }, 1400)).toBe(900);
    expect(replyStyleMaxChars({ length: 'long' }, 1400)).toBe(1400);
    expect(replyStyleMaxChars({ length: 'short' }, 300)).toBe(300);
  });

  it('refuses a malformed value in plain words, and reads one as unset', () => {
    expect(replyStyleProblem({ length: 'tiny' })).toMatch(/length is one of/);
    expect(replyStyleProblem({ colour: 'red' })).toMatch(
      /no part called colour/,
    );
    expect(replyStyleProblem({ emoji: 'yes' })).toMatch(/true or false/);
    expect(replyStyleProblem('short')).toMatch(/needs/);
    expect(replyStyleProblem({ length: null, emoji: true })).toBeNull();
    expect(replyStyleLines({ length: 'tiny' })).toBe('');
  });

  it('splits a long WhatsApp reply between paragraphs, then sentences, into at most three', () => {
    const para = (n: number) =>
      Array.from({ length: n }, (_, i) => `Sentence ${i + 1} is here.`).join(
        ' ',
      );
    expect(splitReply('Short reply.')).toEqual(['Short reply.']);
    const two = `${para(12)}\n\n${para(12)}`;
    const parts = splitReply(two, { target: 300 });
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.length).toBeLessThanOrEqual(3);
    // Nothing lost, nothing cut inside a sentence.
    expect(parts.join(' ').replace(/\s+/g, ' ')).toBe(two.replace(/\s+/g, ' '));
    parts.forEach((p) => expect(p).toMatch(/\.$/));
    // A very long reply keeps everything, the rest in the last message.
    const long = Array.from({ length: 8 }, () => para(6)).join('\n\n');
    const three = splitReply(long, { target: 200, max: 3 });
    expect(three).toHaveLength(3);
    expect(three.join(' ').replace(/\s+/g, ' ')).toBe(
      long.replace(/\s+/g, ' '),
    );
  });
});
