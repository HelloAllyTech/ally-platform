import { WhatsAppInboundService } from '../whatsapp-inbound.service';
import { Chatbot } from 'src/chatbot/entity/chatbot.entity';
import {
  agentBot as bot,
  ANSWER,
  buildInboundHarness,
  inboundText,
} from './whatsapp-inbound-agent.fixtures';

const paragraph = (topic: string) =>
  Array.from(
    { length: 6 },
    (_, i) => `${topic} point ${i + 1} explains one more part of the answer.`,
  ).join(' ');
const LONG = [paragraph('First'), paragraph('Second'), paragraph('Third')].join(
  '\n\n',
);

/**
 * Good Bots phase 5, Reply style: with "split long WhatsApp replies" on, a long reply it wrote goes
 * as a few short messages, in order; the stored row keeps the whole reply, and a send that fails
 * part-way resumes without repeating a message that went.
 */
describe('WhatsAppInboundService: a reply split into short messages', () => {
  let service: WhatsAppInboundService;
  let provider: { sendText: jest.Mock };
  let chatbot: Chatbot;
  let savedMessages: Record<string, unknown>[];

  const build = async (replyStyle: Record<string, unknown> | null) => {
    chatbot = { ...bot(), settings: { replyStyle } } as unknown as Chatbot;
    ({ service, provider, savedMessages } = await buildInboundHarness({
      chatbot: () => chatbot,
      agentAnswer: { ...ANSWER, answer: LONG, citations: [] },
    }));
  };
  const sentTexts = () =>
    provider.sendText.mock.calls.map((call) => call[1] as string);

  it('sends one message when the style leaves splitting off', async () => {
    await build(null);
    await service.handle(inboundText('tell me everything'));
    expect(provider.sendText).toHaveBeenCalledTimes(1);
  });

  it('sends a long reply as a few short messages, keeping the whole reply on its row', async () => {
    await build({ splitOnWhatsApp: true });
    await service.handle(inboundText('tell me everything'));
    const texts = sentTexts();
    expect(texts.length).toBeGreaterThan(1);
    expect(texts.length).toBeLessThanOrEqual(3);
    expect(texts[0].startsWith('First point 1')).toBe(true);
    expect(texts.join(' ').replace(/\s+/g, ' ')).toBe(
      LONG.replace(/\s+/g, ' '),
    );
    const outbound = savedMessages.find((m) => m.direction === 'outbound');
    expect(String(outbound?.body).replace(/\s+/g, ' ')).toBe(
      LONG.replace(/\s+/g, ' '),
    );
  }, 20_000);

  it('resumes after a failed message without sending one twice', async () => {
    await build({ splitOnWhatsApp: true });
    provider.sendText
      .mockResolvedValueOnce({ providerMessageId: 'wamid.1' })
      .mockRejectedValueOnce(new Error('socket hang up'))
      .mockResolvedValue({ providerMessageId: 'wamid.n' });
    await service.handle(inboundText('tell me everything'));
    const texts = sentTexts();
    // The second message was tried twice; the first went once.
    expect(texts.filter((t) => t === texts[0])).toHaveLength(1);
    expect(texts[1]).toBe(texts[2]);
    expect(new Set(texts).size).toBe(texts.length - 1);
  }, 30_000);
});
