import { WaHandledBy } from 'src/whatsapp/enum/whatsapp.enum';
import { AgentRuntimeUsed } from '../../enum/chatbot.enum';
import { replyUsed } from '../reply-used';
import { buildChatbotService } from './chatbot-service.fixtures';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: { getUserId: () => 7, getExecutionId: () => undefined },
}));

/** OX1 §5: the "Used" chips under a test reply, from what the run already records. */
describe('replyUsed', () => {
  it('names the exact answer it gave word for word', () => {
    expect(
      replyUsed({
        handledBy: WaHandledBy.TEMPLATE,
        retrievalMeta: {
          exactAnswer: { id: 'ea-1', question: 'Fees?', how: 'exact' },
        },
      }),
    ).toEqual([{ kind: 'exact_answer', id: 'ea-1', question: 'Fees?' }]);
  });

  it('splits pages from documents, once each, in the order cited', () => {
    expect(
      replyUsed({
        handledBy: WaHandledBy.RAG,
        citations: [
          {
            document_title: 'Timings',
            source_url: 'https://example.org/timings',
          },
          { document_title: 'Fees.pdf', document_id: 'd-1', source_url: '' },
          {
            document_title: 'Timings',
            source_url: 'https://example.org/timings',
          },
          { document_title: 'Fees.pdf', document_id: 'd-1', page_from: 2 },
        ],
      }),
    ).toEqual([
      {
        kind: 'page',
        title: 'Timings',
        url: 'https://example.org/timings',
      },
      { kind: 'document', title: 'Fees.pdf', documentId: 'd-1' },
    ]);
  });

  it('names each list the run looked up or wrote, by its name', () => {
    expect(
      replyUsed(
        { handledBy: WaHandledBy.RAG },
        {
          runs: [
            { tool: 'find_slots' },
            { tool: 'create_slots' },
            { tool: 'find_menu' },
            { tool: 'hand_over' },
          ],
          listNames: new Map([['slots', 'Appointments']]),
        },
      ),
    ).toEqual([
      { kind: 'list', key: 'slots', name: 'Appointments', wrote: true },
      { kind: 'list', key: 'menu', name: 'menu', wrote: false },
    ]);
  });

  it('adds the hand-over and the media item', () => {
    expect(
      replyUsed(
        { handledBy: WaHandledBy.RAG, handover: 'assistant' },
        { media: { id: 'm-1', title: 'Menu card' } },
      ),
    ).toEqual([
      { kind: 'handover' },
      { kind: 'media', id: 'm-1', title: 'Menu card' },
    ]);
  });

  it('says "no source" only for a reply that said it did not know', () => {
    expect(replyUsed({ handledBy: WaHandledBy.DECLINED })).toEqual([
      { kind: 'no_source' },
    ]);
    // A greeting used nothing, and isn't a "didn't know".
    expect(replyUsed({ handledBy: WaHandledBy.RAG })).toEqual([]);
  });

  it('shows the crisis reply alone: nothing else shaped it', () => {
    expect(
      replyUsed({
        handledBy: WaHandledBy.CRISIS,
        citations: [{ document_title: 'x', source_url: 'https://x.org' }],
      }),
    ).toEqual([{ kind: 'crisis' }]);
  });
});

describe('ChatbotService.test and "Used"', () => {
  it('returns what the reply used with the test result', async () => {
    const { service, respond } = buildChatbotService();
    respond.mockResolvedValueOnce({
      handledBy: WaHandledBy.RAG,
      body: 'We open at 9.',
      citations: [
        { document_title: 'Timings', source_url: 'https://example.org/t' },
      ],
    });
    const result = await service.test('bot-1', { message: 'When?' });
    expect(result.used).toEqual([
      { kind: 'page', title: 'Timings', url: 'https://example.org/t' },
    ]);
  });

  /**
   * U6: "In a real chat, your team would be alerted." A crisis message in a test chat gets the
   * crisis reply and says which alert a real chat would raise, but raises none.
   */
  it('never alerts the team from a test chat, even on a crisis reply', async () => {
    const { service, respond } = buildChatbotService();
    const emit = jest.fn();
    (service as unknown as { emitter: unknown }).emitter = { emit };
    respond.mockResolvedValueOnce({
      handledBy: WaHandledBy.CRISIS,
      body: 'Please call 112 now.',
      crisis: { level: 1, path: 'classifier' },
      alert: {
        statusCode: 200,
        timestamp: '2026-12-09T00:00:00Z',
        path: 'chatbot/bot-1',
        message: 'at risk',
        type: 'Chatbot Crisis',
      },
      agent: {
        runtime: AgentRuntimeUsed.V2,
        runId: 'run-9',
        conversationId: 'preview-x',
        trace: [],
      },
    });
    const result = await service.test('bot-1', { message: 'help me' });
    expect(result.handledBy).toBe(WaHandledBy.CRISIS);
    expect(result.wouldAlert).toBe('Chatbot Crisis');
    expect(result.used).toEqual([{ kind: 'crisis' }]);
    expect(emit).not.toHaveBeenCalledWith('exception', expect.anything());
  });
});
