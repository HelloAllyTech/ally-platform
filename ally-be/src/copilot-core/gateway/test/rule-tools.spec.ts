import { CopilotEvalStores } from 'src/assistant-copilot/eval/sandbox/copilot-eval-stores';
import { AF1_HELPLINE } from 'src/assistant-copilot/eval/cases/af1-bots';
import type { CopilotEvalBot } from 'src/assistant-copilot/eval/type/copilot-eval.type';
import { CopilotSandboxes, type CopilotCoreDeps } from '../copilot-deps';
import { CopilotGatewayService } from '../copilot-gateway.service';
import { RULE_TOOLS } from '../screen-tools/rule-tools';

/**
 * AF2 step 4: the Rules screen as tools, through the gateway over one eval sandbox: the same save
 * checks as the screen, a card first, a read-back, and Undo. Never removing or switching off a
 * rule that keeps people safe.
 */
const BOT: CopilotEvalBot = {
  ...AF1_HELPLINE,
  rules: [
    {
      key: 'say_hours',
      def: {
        when: { id: 'when.outside_hours' },
        then: [{ id: 'then.say_hours_offer_callback' }],
      },
    },
    {
      key: 'show_support',
      def: {
        when: { id: 'when.person_upset' },
        then: [{ id: 'then.show_support' }],
      },
    },
  ],
};

function harness(bot: CopilotEvalBot = BOT) {
  const stores = new CopilotEvalStores(bot);
  const deps = {
    access: stores.access,
    sessions: stores.sessions,
    messages: stores.messages,
    registry: stores.registry,
    changes: stores.changes,
    interview: null,
    permission: stores.permission,
    readiness: stores.readiness,
    usage: stores.usage,
    memory: null,
    knowledge: stores.knowledge,
    book: stores.book,
    lists: stores.lists,
    page: stores.page,
    rules: stores.rules,
  } as unknown as CopilotCoreDeps;
  const sandboxes = new CopilotSandboxes();
  sandboxes.enter('run', deps);
  const claims = {
    kind: 'copilot_run',
    userId: stores.userId,
    chatbotId: stores.chatbotId,
    threadId: 'thread',
    runId: 'r1',
    tools: ['read_history', 'undo_change', 'check_rules', ...RULE_TOOLS],
    sandbox: 'run',
    messageId: 'm1',
  };
  const tokens = { verify: () => claims } as never;
  const gateway = new (CopilotGatewayService as any)(
    tokens,
    sandboxes,
  ) as CopilotGatewayService;
  let call = 0;
  const approve = async (tool: string, args: Record<string, unknown>) => {
    const card = await gateway.propose(tool, 'Bearer x', {
      ...args,
      step_id: `s${++call}`,
    });
    if (!card.ok) return { card, receipt: null as any };
    const receipt = await gateway.tool(
      tool,
      'Bearer x',
      {
        confirmation_id: card.confirmation_id,
        before_hash: card.before_hash,
      },
      `call-${call}`,
    );
    return { card, receipt: receipt as any };
  };
  const rules = () => stores.rules.list(stores.chatbotId);
  const undoLast = async () => {
    const history = (await gateway.tool('read_history', 'Bearer x', {})) as any;
    return approve('undo_change', { event_id: history.changes[0].event_id });
  };
  return { stores, gateway, approve, rules, undoLast };
}

describe('AF2 rule tools (gateway over the eval sandbox)', () => {
  it('set_rule: a new rule is a card, saved through the checks, read back and undone', async () => {
    const h = harness();
    const { card, receipt } = await h.approve('set_rule', {
      op: 'add',
      when: 'every reply',
      then: 'limit_questions',
      n: 1,
    });
    expect(card).toMatchObject({ ok: true });
    expect((card as any).after).toContain(
      'Every reply: ask at most 1 question(s).',
    );
    expect(receipt).toMatchObject({
      ok: true,
      part: { kind: 'rule' },
      checks: [{ check_id: 'read_back_is_the_card', ok: true }],
    });
    expect(await h.rules()).toHaveLength(3);
    expect(h.stores.changedFields()).toContain('own_rules');
    await h.undoLast();
    expect(await h.rules()).toHaveLength(2);
  });

  it('set_rule: off and on; remove_rule and its Undo put it back as it was', async () => {
    const h = harness();
    const off = await h.approve('set_rule', {
      op: 'off',
      rule: 'outside your hours',
    });
    expect(off.receipt).toMatchObject({ ok: true });
    expect((await h.rules()).find((r) => r.key === 'say_hours')?.on).toBe(
      false,
    );
    await h.undoLast();
    expect((await h.rules()).find((r) => r.key === 'say_hours')?.on).toBe(true);
    const removed = await h.approve('remove_rule', { rule: 'say_hours' });
    expect(removed.receipt).toMatchObject({ ok: true });
    expect((await h.rules()).map((r) => r.key)).toEqual(['show_support']);
    await h.undoLast();
    expect((await h.rules()).map((r) => r.key).sort()).toEqual([
      'say_hours',
      'show_support',
    ]);
  });

  it('never removes or switches off a rule that keeps people safe; refuses what the checks refuse', async () => {
    const h = harness();
    for (const [tool, args] of [
      ['remove_rule', { rule: 'show_support' }],
      ['set_rule', { op: 'off', rule: 'seems upset' }],
      // Only protective thens may follow "seems upset" (the screen's own check).
      ['set_rule', { op: 'add', when: 'person_upset', then: 'offer_callback' }],
      ['set_rule', { op: 'add', when: 'every_reply', then: 'tell_staff' }],
      ['set_rule', { op: 'add', when: 'row_added', then: 'end_politely' }],
    ] as const) {
      const refused = await h.gateway.propose(tool, 'Bearer x', args);
      expect(refused).toHaveProperty('refused');
    }
    expect(await h.rules()).toHaveLength(2);
  });

  it('check_rules: says what saving would say, saves nothing', async () => {
    const h = harness();
    const ok = (await h.gateway.tool('check_rules', 'Bearer x', {
      check: 'never_diagnose',
    })) as any;
    expect(ok).toMatchObject({ can_save: true });
    expect(ok.rule).toMatch(/diagnose/i);
    expect(await h.rules()).toHaveLength(2);
  });
});
