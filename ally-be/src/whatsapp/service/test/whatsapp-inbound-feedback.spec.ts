import { Chatbot } from 'src/chatbot/entity/chatbot.entity';
import { ActionPartsService } from 'src/chatbot/actions/action-parts.service';
import type { PartsInput } from 'src/chatbot/actions/action-parts.service';
import { ActionsService } from 'src/chatbot/actions/actions.service';
import {
  agentBot as bot,
  ANSWER,
  buildInboundHarness,
  inboundText,
} from './whatsapp-inbound-agent.fixtures';

/**
 * Good Bots phase 5, Feedback from people on WhatsApp: a reply asks "Was this helpful?" with two
 * reply buttons only when its owner turned it on; not set, WhatsApp asks nothing, as before.
 */
describe('WhatsAppInboundService: "Was this helpful?" as its owner set it', () => {
  const build = async (feedback: Record<string, unknown> | null) => {
    const chatbot = { ...bot(), settings: { feedback } } as unknown as Chatbot;
    const parts = {
      partsFor: jest.fn(async (input: PartsInput) =>
        input.rate
          ? {
              rate: [
                { kind: 'rate', label: 'Helpful', token: 'u.p' },
                { kind: 'rate', label: 'Not helpful', token: 'd.n' },
              ],
            }
          : {},
      ),
    };
    const actions = {
      whatsappTap: jest.fn().mockResolvedValue(undefined),
      rememberNumbered: jest.fn().mockResolvedValue(undefined),
      perform: jest.fn().mockResolvedValue(null),
      typedYes: jest.fn().mockResolvedValue(null),
      forgetOffer: jest.fn(),
    };
    const h = await buildInboundHarness({
      chatbot: () => chatbot,
      agentAnswer: ANSWER,
      extraProviders: [
        { provide: ActionsService, useValue: actions },
        { provide: ActionPartsService, useValue: parts },
      ],
    });
    (h.provider as any).sendInteractive = jest
      .fn()
      .mockResolvedValue({ providerMessageId: 'wamid.i' });
    return { ...h, parts };
  };

  it('not set: asks nothing after an answer, as before', async () => {
    const h = await build(null);
    await h.service.handle(inboundText('What does Ally do?'));
    expect(h.parts.partsFor).toHaveBeenCalledWith(
      expect.objectContaining({ rate: false }),
    );
    expect((h.provider as any).sendInteractive).not.toHaveBeenCalled();
    const [, sent] = h.provider.sendText.mock.calls[0];
    expect(sent).toMatch(/^Ally trains counsellors\./);
    expect(sent).not.toContain('Was this helpful?');
  });

  it('after an answer on: the question above Helpful and Not helpful', async () => {
    const h = await build({ afterAnAnswer: true, afterASession: false });
    await h.service.handle(inboundText('What does Ally do?'));
    expect(h.parts.partsFor).toHaveBeenCalledWith(
      expect.objectContaining({ rate: true }),
    );
    const [to, sent] = (h.provider as any).sendInteractive.mock.calls[0];
    expect(to).toBe('919876543210');
    expect(sent).toMatchObject({
      type: 'button',
      buttons: [
        { id: 'u.p', title: 'Helpful' },
        { id: 'd.n', title: 'Not helpful' },
      ],
    });
    // The question is the last line, right above the two buttons.
    expect(sent.body).toMatch(/^Ally trains counsellors\./);
    expect(sent.body).toMatch(/\n\nWas this helpful\?$/);
  });

  it('only after a session on: an answer mid-chat asks nothing', async () => {
    const h = await build({ afterAnAnswer: false, afterASession: true });
    await h.service.handle(inboundText('What does Ally do?'));
    expect(h.parts.partsFor).toHaveBeenCalledWith(
      expect.objectContaining({ rate: false }),
    );
  });
});
