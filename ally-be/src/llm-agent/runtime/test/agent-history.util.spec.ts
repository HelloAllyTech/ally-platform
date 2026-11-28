import {
  agentSummaryBoundary,
  AgentHistoryRow,
  rebuildAgentHistory,
  renderEarlierAgentReceipts,
  renderTurnsForSummary,
  replayAgentHistory,
} from '../agent-history.util';

const receipt = (changed: string[]) => ({
  receipt: { read: [], searched: [], changed, failed: [], warnings: [] },
});

const rows = (count: number): AgentHistoryRow[] =>
  Array.from({ length: count }, (_, index) => ({
    seq: index + 1,
    role: index % 2 === 0 ? 'user' : 'assistant',
    content: `message number ${index + 1}`,
    metadata: index % 2 ? receipt([`change ${index + 1}`]) : null,
  }));

describe('agent history replay', () => {
  it('replays only tool calls that have a result and opens with a user turn', () => {
    const messages = rebuildAgentHistory([
      {
        seq: 1,
        role: 'assistant',
        content: 'hello',
        toolCalls: [
          { id: 't1', name: 'read', input: {} },
          { id: 't2', name: 'dangling', input: {} },
        ],
        toolResults: [{ toolUseId: 't1', name: 'read', result: { ok: true } }],
      },
      { seq: 2, role: 'assistant', content: 'again' },
      { seq: 3, role: 'assistant', content: 'note' },
    ]);
    expect(messages[0]).toEqual({
      role: 'user',
      content: '(conversation start)',
    });
    const blocks = messages[1].content;
    expect(blocks.map((b: any) => b.type)).toEqual(['text', 'tool_use']);
    expect(messages[2].content[0].tool_use_id).toBe('t1');
    // Two assistant rows in a row get a user turn between them.
    expect(messages[3].role).toBe('assistant');
    expect(messages[4]).toEqual({ role: 'user', content: '(continue)' });
  });

  it('places the boundary on a user row', () => {
    expect(agentSummaryBoundary(rows(10), 40, 4)).toBe(0);
    expect(agentSummaryBoundary(rows(50), 40, 5)).toBe(44);
  });

  it('renders receipts newest last within the budget', () => {
    const text = renderEarlierAgentReceipts(rows(6), 40);
    expect(text).toContain('#6');
    expect(text).toContain('older turn(s) omitted');
  });

  it('labels turns for the summariser with their receipts', () => {
    const text = renderTurnsForSummary(rows(2), {
      user: 'Author',
      agent: 'You',
    });
    expect(text).toContain('Author: message number 1');
    expect(text).toContain('[receipt: changed: change 2]');
  });

  it('summarises once and reuses a stored summary for the same boundary', async () => {
    const summarise = jest.fn().mockResolvedValue('notes');
    const persist = jest.fn();
    const history = rows(50);
    const first = await replayAgentHistory({
      history,
      summariseAfter: 40,
      keepRecent: 6,
      summarise,
      persist,
    });
    expect(String(first[0].content)).toContain('notes');
    expect(persist).toHaveBeenCalledWith({ uptoSeq: 44, text: 'notes' });

    summarise.mockClear();
    await replayAgentHistory({
      history,
      summariseAfter: 40,
      keepRecent: 6,
      stored: { uptoSeq: 44, text: 'kept' },
      summarise,
      persist,
    });
    expect(summarise).not.toHaveBeenCalled();
  });

  it('replays in full when summarising fails', async () => {
    const onError = jest.fn();
    const history = rows(50);
    const out = await replayAgentHistory({
      history,
      summariseAfter: 40,
      keepRecent: 6,
      summarise: () => Promise.reject(new Error('down')),
      persist: jest.fn(),
      onError,
    });
    expect(onError).toHaveBeenCalled();
    expect(out.length).toBeGreaterThanOrEqual(50);
  });
});
