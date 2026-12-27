import axios from 'axios';
import { CopilotRelayService } from '../copilot-relay.service';

jest.mock('axios');

/**
 * S-199: an answered card is marked on its message too. Only the session's copy was dropped, so
 * after a reload the setup screen showed the card with a live Confirm, and pressing it failed.
 */
describe('CopilotRelayService.answer: the card on its message is settled', () => {
  const relay = new CopilotRelayService(
    { ai: { apiUrl: 'http://ai', outboundApiKey: 'k' } } as any,
    { gatewayUrl: () => 'http://gw', sign: () => 't' } as any,
  );
  const deps = () =>
    ({
      access: { assertMember: jest.fn().mockResolvedValue({ chatbot: {} }) },
      sessions: {
        ensure: jest.fn().mockResolvedValue({
          id: 's1',
          metadata: {
            confirmations: {
              c1: { graph: true, requestedBy: 7, messageId: 'm1' },
            },
          },
        }),
        dropConfirmation: jest.fn().mockResolvedValue(undefined),
      },
      messages: {
        appendMessage: jest.fn(),
        checkpointMessage: jest.fn(),
        settleCard: jest.fn().mockResolvedValue(undefined),
      },
    }) as any;
  const resumeWith = (data: unknown) =>
    (axios.post as jest.Mock).mockResolvedValueOnce({ data });
  const receipt = {
    receipt_id: 'r1',
    state: 'applied',
    step_id: 's',
    diff: [
      { field: 'languages', label: 'Languages', before: [], after: ['en'] },
    ],
  };

  it('marks a confirmed card confirmed', async () => {
    resumeWith({ outward: [], cards: [], language: 'en', receipts: [receipt] });
    const d = deps();
    await relay.answer(d, 'b1', 'c1', true, 7);
    expect(d.messages.settleCard).toHaveBeenCalledWith(
      'm1',
      'c1',
      'confirmed',
      7,
    );
  });

  it('marks a declined card declined', async () => {
    resumeWith({ outward: [], cards: [], language: 'en', receipts: [] });
    const d = deps();
    await relay.answer(d, 'b1', 'c1', false, 7);
    expect(d.messages.settleCard).toHaveBeenCalledWith(
      'm1',
      'c1',
      'declined',
      7,
    );
  });

  it('marks a confirmed card whose write was refused not made', async () => {
    resumeWith({ outward: [], cards: [], language: 'en', receipts: [] });
    const d = deps();
    await relay.answer(d, 'b1', 'c1', true, 7).catch(() => undefined);
    expect(d.messages.settleCard).toHaveBeenCalledWith(
      'm1',
      'c1',
      'not_made',
      7,
    );
  });
});
