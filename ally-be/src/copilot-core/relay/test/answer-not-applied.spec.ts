import axios from 'axios';
import { UnprocessableEntityException } from '@nestjs/common';
import { CopilotRelayService } from '../copilot-relay.service';

jest.mock('axios');

/** AF3 (browser run): Confirm on a card the core then refused must never read "Confirmed". */
describe('CopilotRelayService.answer: a refused write after Confirm', () => {
  const relay = new CopilotRelayService(
    { ai: { apiUrl: 'http://ai', outboundApiKey: 'k' } } as any,
    { gatewayUrl: () => 'http://gw', sign: () => 't' } as any,
  );
  const card = { graph: true, requestedBy: 7, messageId: 'm1' };
  const deps = () =>
    ({
      access: { assertMember: jest.fn().mockResolvedValue({ chatbot: {} }) },
      sessions: {
        ensure: jest.fn().mockResolvedValue({
          id: 's1',
          metadata: { confirmations: { c1: card } },
        }),
        dropConfirmation: jest.fn().mockResolvedValue(undefined),
      },
    }) as any;
  const resumeWith = (data: unknown) =>
    (axios.post as jest.Mock).mockResolvedValueOnce({ data });
  const p8 = {
    text_id: 'P-8',
    values: { label: 'Exact answers', reason: 'refused' },
    source: 'x',
  };

  it('refuses with the core own line, in the turn language, when nothing was written', async () => {
    resumeWith({ outward: [p8], receipts: [], cards: [], language: 'hi' });
    const d = deps();
    const error = await relay
      .answer(d, 'b1', 'c1', true, 7)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    const body = (error as UnprocessableEntityException).getResponse() as any;
    expect(body.errorCode).toBe('not_applied');
    expect(body.message).toContain('नहीं बदल पाया');
    // The card is gone on the server either way: it can't be confirmed twice.
    expect(d.sessions.dropConfirmation).toHaveBeenCalledWith('s1', 'c1');
  });

  it('still answers a declined card plainly', async () => {
    resumeWith({ outward: [], receipts: [], cards: [], language: 'en' });
    await expect(relay.answer(deps(), 'b1', 'c1', false, 7)).resolves.toEqual(
      expect.objectContaining({ accepted: false, change: null }),
    );
  });

  it('returns the change when the write left a receipt', async () => {
    resumeWith({
      outward: [],
      cards: [],
      language: 'en',
      receipts: [
        {
          receipt_id: 'r1',
          state: 'waiting',
          step_id: 's',
          diff: [
            {
              field: 'exactAnswers',
              label: 'Exact answers',
              before: [],
              after: [1],
            },
          ],
        },
      ],
    });
    const out = await relay.answer(deps(), 'b1', 'c1', true, 7);
    expect(out.accepted).toBe(true);
    expect(out.change).toEqual(
      expect.objectContaining({ field: 'exactAnswers', staged: true }),
    );
  });
});
