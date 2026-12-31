import { WhatsAppInboundService } from '../whatsapp-inbound.service';
import { Chatbot } from 'src/chatbot/entity/chatbot.entity';
import {
  agentBot as bot,
  ANSWER,
  buildInboundHarness,
  inboundText,
} from './whatsapp-inbound-agent.fixtures';

const MARKDOWN = [
  '## Fees',
  '',
  'Here is what we **charge**:',
  '',
  '* Intake: **₹500**',
  '',
  'Book at [our page](https://ex.com/book).',
].join('\n');

const WHATSAPP = [
  '*Fees*',
  '',
  'Here is what we *charge*:',
  '',
  '- Intake: *₹500*',
  '',
  'Book at our page (https://ex.com/book).',
].join('\n');

/**
 * A good bot's reply is Markdown as the model wrote it. What goes to WhatsApp is the same text drawn
 * with WhatsApp's own marks (`markdownToWhatsApp`); the stored message keeps the Markdown, which the
 * web chat and the inbox draw.
 */
describe('WhatsAppInboundService: Markdown in a reply', () => {
  let service: WhatsAppInboundService;
  let provider: { sendText: jest.Mock };
  let savedMessages: Record<string, unknown>[];

  const build = async (replyStyle: Record<string, unknown> | null = null) => {
    const chatbot = {
      ...bot(),
      settings: { replyStyle },
    } as unknown as Chatbot;
    ({ service, provider, savedMessages } = await buildInboundHarness({
      chatbot: () => chatbot,
      agentAnswer: { ...ANSWER, answer: MARKDOWN, citations: [] },
    }));
  };

  it('sends WhatsApp marks, not Markdown', async () => {
    await build();
    await service.handle(inboundText('what are the fees'));
    expect(provider.sendText).toHaveBeenCalledTimes(1);
    expect(provider.sendText.mock.calls[0][1]).toBe(WHATSAPP);
  });

  it('keeps the Markdown on the stored message', async () => {
    await build();
    await service.handle(inboundText('what are the fees'));
    const outbound = savedMessages.find((m) => m.direction === 'outbound');
    expect(outbound?.body).toBe(MARKDOWN);
  });

  it('converts each message of a split reply', async () => {
    const long = Array.from(
      { length: 3 },
      (_, i) =>
        `**Part ${i + 1}** ` +
        Array.from(
          { length: 6 },
          () => 'one more sentence of the answer.',
        ).join(' '),
    ).join('\n\n');
    ({ service, provider, savedMessages } = await buildInboundHarness({
      chatbot: () =>
        ({
          ...bot(),
          settings: { replyStyle: { splitOnWhatsApp: true } },
        }) as unknown as Chatbot,
      agentAnswer: { ...ANSWER, answer: long, citations: [] },
    }));
    await service.handle(inboundText('tell me everything'));
    const texts = provider.sendText.mock.calls.map((c) => c[1] as string);
    expect(texts.length).toBeGreaterThan(1);
    expect(texts.join('\n')).toContain('*Part 1*');
    expect(texts.join('\n')).not.toContain('**');
  }, 20_000);
});
