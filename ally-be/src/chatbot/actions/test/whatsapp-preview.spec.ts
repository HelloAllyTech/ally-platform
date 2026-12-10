import { whatsappPreviewFor } from '../whatsapp-parts';
import type { ReplyParts } from '../action-parts.service';

const tap = (label: string) => ({
  kind: 'choose' as const,
  label,
  token: `tok-${label}`,
});

describe('Good Bots phase 3: Try it’s WhatsApp view', () => {
  it('a reply with no taps is plain text', () => {
    expect(whatsappPreviewFor('Hello there.', null, 'en')).toEqual({
      kind: 'text',
      text: 'Hello there.',
      cut: [],
      dropped: 0,
    });
  });

  it('up to three short choices are reply buttons', () => {
    const parts: ReplyParts = {
      choices: { options: [tap('Yes'), tap('No')] },
    } as ReplyParts;
    const view = whatsappPreviewFor('Ready?', parts, 'en');
    expect(view.kind).toBe('buttons');
    expect(view.buttons?.map((b) => b.title)).toEqual(['Yes', 'No']);
    expect(view.buttons?.[0].token).toBe('tok-Yes');
    expect(view.cut).toEqual([]);
  });

  it('more than three choices are a list, and a long label is cut at 24', () => {
    const long = 'How do I talk to my teenager about exams?';
    const parts: ReplyParts = {
      choices: { options: [tap('One'), tap('Two'), tap('Three'), tap(long)] },
    } as ReplyParts;
    const view = whatsappPreviewFor('Pick one.', parts, 'en');
    expect(view.kind).toBe('list');
    expect(view.list?.rows).toHaveLength(4);
    expect(view.cut).toHaveLength(1);
    expect(view.cut[0].label).toBe(long);
    expect(view.cut[0].shown.length).toBeLessThanOrEqual(24);
  });

  it('counts choices past the tenth, which WhatsApp never shows', () => {
    const parts: ReplyParts = {
      choices: {
        options: Array.from({ length: 12 }, (_, i) => tap(`Choice ${i + 1}`)),
      },
    } as ReplyParts;
    const view = whatsappPreviewFor('Pick one.', parts, 'en');
    expect(view.dropped).toBe(2);
    expect(view.list?.rows).toHaveLength(10);
  });

  it('a body too long for an interactive message goes as numbered text', () => {
    const parts: ReplyParts = {
      choices: { options: [tap('Yes'), tap('No')] },
    } as ReplyParts;
    const view = whatsappPreviewFor('x'.repeat(1100), parts, 'en');
    expect(view.kind).toBe('numbered');
    expect(view.text).toContain('1. Yes');
  });
});
