import { UsageChannel, UsageKind } from '../enum/billing.enum';
import {
  InProcessUsageListener,
  seqFor,
} from '../service/in-process-usage.listener';
import { usageGroupOf } from '../util/usage-groups';
import { formatMoney } from '../util/money-format';

describe('MESH2: usage groups', () => {
  it.each([
    [UsageKind.CUSTOMER_REPLY, 'whatsapp-agent-step', 'answering'],
    [UsageKind.CRISIS_CHECK, 'whatsapp-crisis-classify', 'safety'],
    [UsageKind.CRISIS_CHECK_BLOCKED, null, 'safety'],
    [UsageKind.CUSTOMER_REPLY, 'whatsapp-translate-query', 'translation'],
    [UsageKind.CHANGE_BY_CHAT, 'assistant-copilot-turn', 'building'],
    [UsageKind.CHECKUP, 'checkup-questions', 'testing'],
    [UsageKind.WHATSAPP, null, 'whatsapp'],
    [UsageKind.VOICE_NOTE, null, 'voice_and_search'],
    [
      UsageKind.CUSTOMER_REPLY,
      'knowledge-search-embedding',
      'voice_and_search',
    ],
  ])('%s / %s is %s', (kind, task, group) => {
    expect(usageGroupOf(kind, task)).toBe(group);
  });

  it("never shows Ally's own work", () => {
    expect(usageGroupOf(UsageKind.TEMPLATE_INDEX, null)).toBeNull();
    expect(usageGroupOf(UsageKind.JUDGE, 'model-call-judge')).toBeNull();
  });

  it('formats dollars in one place, with small costs still visible', () => {
    expect(formatMoney(4_200_000)).toBe('$4.20');
    expect(formatMoney(4_200)).toBe('$0.0042');
  });
});

describe('MESH2: ally-be calls charged through the ledger', () => {
  const call = (over: Record<string, unknown> = {}) => ({
    callId: '0f1e2d3c-4b5a-4968-8776-655443322110',
    taskId: 'exact-answers-match',
    provider: 'openai',
    model: 'gpt-5.4-mini',
    usage: { inputTokens: 100, outputTokens: 10 },
    occurredAt: new Date(),
    context: {
      runId: 'run-1',
      chatbotId: 'bot-1',
      channel: UsageChannel.WHATSAPP,
      runKind: UsageKind.CUSTOMER_REPLY,
    },
    ...over,
  });

  it("records under the turn's run, one key per call", () => {
    const metered = InProcessUsageListener.meteredCallFor(call() as never)!;
    expect(metered).toMatchObject({
      runId: 'run-1',
      step: -1,
      seq: seqFor('0f1e2d3c-4b5a-4968-8776-655443322110'),
      kind: UsageKind.CUSTOMER_REPLY,
      task: 'exact-answers-match',
    });
  });

  it('never double-charges the copilot, and skips work with no one to bill', () => {
    expect(
      InProcessUsageListener.meteredCallFor(
        call({ taskId: 'assistant-copilot-turn' }) as never,
      ),
    ).toBeNull();
    expect(
      InProcessUsageListener.meteredCallFor(
        call({ context: undefined }) as never,
      ),
    ).toBeNull();
  });

  it('Ally-paid work names no payer', () => {
    const metered = InProcessUsageListener.meteredCallFor(
      call({
        context: {
          chatbotId: 'bot-1',
          creatorUserId: 1,
          payerAccountId: 'acc',
          channel: UsageChannel.OWNER,
          runKind: UsageKind.CHECKUP,
          allyPaidKind: UsageKind.PACK_SUITE,
        },
      }) as never,
    )!;
    expect(metered.kind).toBe(UsageKind.PACK_SUITE);
    expect(metered.payerAccountId).toBeNull();
    expect(metered.creatorUserId).toBeNull();
  });
});
