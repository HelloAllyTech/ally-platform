import {
  ConversationChannel,
  ConversationMessageRole,
} from '../../enum/conversation.enum';
import { ConversationService } from '../../service/conversation.service';

/** RX1 G1: every stored message has its identity numbers masked, on every pack and channel. */
describe('ConversationService.appendMessage masks identity numbers', () => {
  const setup = () => {
    const values = jest.fn();
    const builder = {
      insert: () => builder,
      into: () => builder,
      values: (v: unknown) => {
        values(v);
        return builder;
      },
      orIgnore: () => builder,
      returning: () => builder,
      execute: jest.fn().mockResolvedValue({ raw: [{ id: 'm1' }] }),
    };
    const messageRepository = {
      createQueryBuilder: () => builder,
      findOne: jest.fn().mockResolvedValue({ id: 'm1' }),
    };
    const service = new ConversationService(
      {} as never,
      {} as never,
      messageRepository as never,
    );
    return { service, values };
  };

  const append = (text: string, role: ConversationMessageRole) => {
    const h = setup();
    return h.service
      .appendMessage('c1', {
        channel: ConversationChannel.WHATSAPP,
        direction: 'inbound' as never,
        role,
        text,
        status: 'received' as never,
      })
      .then(() => h.values.mock.calls[0][0] as { text: string });
  };

  it("a visitor's Aadhaar number is stored masked; their phone is kept", async () => {
    const stored = await append(
      'aadhaar 4521 8890 1234, call 9822012345',
      ConversationMessageRole.USER,
    );
    expect(stored.text).toBe('aadhaar [id number], call 9822012345');
  });

  it('a reply that repeats one is stored masked too', async () => {
    const stored = await append(
      'I have noted PAN ABCDE1234F.',
      ConversationMessageRole.ASSISTANT,
    );
    expect(stored.text).toBe('I have noted PAN [id number].');
  });
});
