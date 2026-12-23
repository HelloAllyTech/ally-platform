import { CopilotEvalStores } from 'src/assistant-copilot/eval/sandbox/copilot-eval-stores';
import { AF1_HELPLINE } from 'src/assistant-copilot/eval/cases/af1-bots';
import type { CopilotEvalBot } from 'src/assistant-copilot/eval/type/copilot-eval.type';
import { CopilotSandboxes, type CopilotCoreDeps } from '../copilot-deps';
import { CopilotGatewayService } from '../copilot-gateway.service';
import { PAGE_TOOLS } from '../screen-tools/page-tools';

/**
 * AF2 step 4: Share → Chat page as tools, through the gateway over one eval sandbox: a card first,
 * the write only from that card, a read-back, and Undo as the inverse card. Never the page's
 * status, never "anyone with the link".
 */
const BOT: CopilotEvalBot = {
  ...AF1_HELPLINE,
  page: {
    title: 'Talk to Sahara',
    assistantName: 'Sahara',
    welcome: 'Hello, how can we help?',
    colour: '#1F6FEB',
    startCardOptions: [
      { kind: 'callback', list: 'Call-back bookings', key: 'callbacks' },
    ],
    people: [{ id: 'p1', kind: 'email', value: 'asha@example.org' }],
  },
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
  } as unknown as CopilotCoreDeps;
  const sandboxes = new CopilotSandboxes();
  sandboxes.enter('run', deps);
  const claims = {
    kind: 'copilot_run',
    userId: stores.userId,
    chatbotId: stores.chatbotId,
    threadId: 'thread',
    runId: 'r1',
    tools: ['read_history', 'undo_change', ...PAGE_TOOLS],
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
  const page = () => stores.page.read(stores.chatbotId);
  const undoLast = async () => {
    const history = (await gateway.tool('read_history', 'Bearer x', {})) as any;
    return approve('undo_change', { event_id: history.changes[0].event_id });
  };
  return { stores, gateway, approve, page, undoLast };
}

describe('AF2 chat page tools (gateway over the eval sandbox)', () => {
  it('set_chat_page: the welcome line is a card, a read-back and an Undo', async () => {
    const h = harness();
    const { card, receipt } = await h.approve('set_chat_page', {
      part: 'welcome',
      value: 'Namaste! Ask us anything.',
    });
    expect(card).toMatchObject({
      ok: true,
      before: 'Hello, how can we help?',
      after: 'Namaste! Ask us anything.',
    });
    expect(receipt).toMatchObject({
      ok: true,
      part: { kind: 'chat_page_look' },
      checks: [{ check_id: 'read_back_is_the_card', ok: true }],
    });
    expect((await h.page()).welcome).toBe('Namaste! Ask us anything.');
    expect(h.stores.changedFields()).toContain('chat_page_look');
    await h.undoLast();
    expect((await h.page()).welcome).toBe('Hello, how can we help?');
  });

  it('set_chat_page: colour as hex, bubble as a choice, and never the status', async () => {
    const h = harness();
    const colour = await h.approve('set_chat_page', {
      field: 'colour',
      value: 'green, this one: 0f766e',
    });
    expect(colour.card).toMatchObject({ ok: true, after: '#0F766E' });
    const bubble = await h.approve('set_chat_page', {
      part: 'bubble',
      value: 'dark',
    });
    expect(bubble.receipt).toMatchObject({
      ok: true,
      part: { kind: 'website_bubble' },
    });
    expect((await h.page()).bubble).toBe('ink');
    for (const args of [
      { part: 'colour', value: 'teal' },
      { part: 'status', value: 'on' },
      { part: 'theme', value: 'neon' },
    ]) {
      const refused = await h.gateway.propose(
        'set_chat_page',
        'Bearer x',
        args,
      );
      expect(refused).toHaveProperty('refused');
    }
  });

  it('set_start_cards: add an own card from the automatic ones, remove it, go back to automatic', async () => {
    const h = harness();
    const add = await h.approve('set_start_cards', {
      op: 'add',
      title: 'Fees',
      send: 'What are the fees?',
    });
    expect(add.card).toMatchObject({
      ok: true,
      before: null,
      after: ['Call-back bookings', 'Fees'],
    });
    expect(add.receipt).toMatchObject({ ok: true });
    expect((await h.page()).startCards).toMatchObject({
      cards: [
        { type: 'list', key: 'callbacks' },
        { type: 'own', title: 'Fees', send: 'What are the fees?' },
      ],
    });
    const remove = await h.approve('set_start_cards', {
      op: 'remove',
      title: 'fees',
    });
    expect(remove.card).toMatchObject({ after: ['Call-back bookings'] });
    const auto = await h.approve('set_start_cards', { op: 'auto' });
    expect(auto.receipt).toMatchObject({ ok: true });
    expect((await h.page()).startCards).toBeNull();
    // Undo of "automatic" puts the owner's choice back exactly.
    await h.undoLast();
    expect((await h.page()).startCards).toMatchObject({
      cards: [{ type: 'list', key: 'callbacks' }],
    });
  });

  it('set_access: add and remove invited emails; never opens the page to anyone', async () => {
    const h = harness();
    const add = await h.approve('set_access', {
      op: 'add',
      emails: 'ravi@example.org, not-an-email, asha@example.org',
    });
    expect(add.card).toMatchObject({
      ok: true,
      before: ['asha@example.org'],
      after: ['asha@example.org', 'ravi@example.org'],
    });
    expect(add.receipt).toMatchObject({
      ok: true,
      part: { kind: 'who_can_chat' },
    });
    const remove = await h.gateway.propose('set_access', 'Bearer x', {
      op: 'remove',
      emails: 'asha@example.org',
    });
    expect((remove as any).card.kind).toBe('confirm');
    await h.undoLast();
    expect((await h.page()).people.map((p) => p.value)).toEqual([
      'asha@example.org',
    ]);
    const open = await h.gateway.propose('set_access', 'Bearer x', {
      op: 'mode',
      value: 'public',
    });
    expect(open).toHaveProperty('refused');
  });
});
