import { CopilotEvalStores } from 'src/assistant-copilot/eval/sandbox/copilot-eval-stores';
import { AF1_HELPLINE } from 'src/assistant-copilot/eval/cases/af1-bots';
import type { CopilotEvalBot } from 'src/assistant-copilot/eval/type/copilot-eval.type';
import { CopilotSandboxes, type CopilotCoreDeps } from '../copilot-deps';
import { CopilotGatewayService } from '../copilot-gateway.service';
import { SHELF_TOOLS } from '../screen-tools/shelf-tools';

/**
 * AF2 step 4: the shelf as tools, through the gateway over one eval sandbox: a card first, the
 * shelf's own add, a read-back, Undo of a waiting part; a clash or answers to fill go to the Shelf
 * screen. Made-up parts only.
 */
const PARTS = [
  {
    id: 'p-callbacks',
    title: 'Call-back requests',
    kind: 'list',
    description: 'A list of people who asked to be called back.',
    official: true,
    yours: false,
  },
  {
    id: 'p-faq',
    title: 'Fees answers',
    kind: 'exact_answers',
    description: 'Set answers about fees.',
    official: true,
    yours: false,
    needsAnswers: true,
  },
  {
    id: 'p-hours',
    title: 'Opening hours rule',
    kind: 'rule',
    description: 'Says when you open.',
    official: true,
    yours: false,
    clashes: [
      { kind: 'rule' as const, key: 'say_hours', suggested: 'say_hours_2' },
    ],
  },
];

const bot = (live: boolean): CopilotEvalBot => ({
  ...AF1_HELPLINE,
  shelf: {
    parts: PARTS,
    live,
    savable: {
      lists: [{ key: 'callbacks', name: 'Call-back bookings' }],
      session: null,
      rules: ['say_hours'],
      exactAnswers: 0,
    },
  },
});

function harness(b: CopilotEvalBot = bot(true)) {
  const stores = new CopilotEvalStores(b);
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
    shelf: stores.shelf,
  } as unknown as CopilotCoreDeps;
  const sandboxes = new CopilotSandboxes();
  sandboxes.enter('run', deps);
  const claims = {
    kind: 'copilot_run',
    userId: stores.userId,
    chatbotId: stores.chatbotId,
    threadId: 'thread',
    runId: 'r1',
    tools: ['read_history', 'undo_change', 'find_shelf_parts', ...SHELF_TOOLS],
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
  const onBot = () => stores.shelf.inUse(stores.chatbotId);
  const undoLast = async () => {
    const history = (await gateway.tool('read_history', 'Bearer x', {})) as any;
    return approve('undo_change', { event_id: history.changes[0].event_id });
  };
  return { stores, gateway, approve, onBot, undoLast };
}

describe('AF2 shelf tools (gateway over the eval sandbox)', () => {
  it('add_shelf_part: on a live bot the part waits for Publish; Undo takes it back out', async () => {
    const h = harness();
    const { card, receipt } = await h.approve('add_shelf_part', {
      part: 'call-back requests',
    });
    expect(card).toMatchObject({
      ok: true,
      after: ['Call-back requests (waits for Publish)'],
    });
    expect(receipt).toMatchObject({
      ok: true,
      part: { kind: 'shelf_list' },
      checks: [{ check_id: 'read_back_is_the_card', ok: true }],
    });
    expect(h.stores.changedFields()).toContain('lists');
    await h.undoLast();
    expect((await h.onBot()).waiting).toEqual([]);
  });

  it('add_shelf_part on a draft is on the bot at once, with no Undo here', async () => {
    const h = harness(bot(false));
    const { receipt } = await h.approve('add_shelf_part', {
      part: 'Call-back requests',
    });
    expect(receipt).toMatchObject({ ok: true });
    expect((await h.onBot()).titles).toEqual(['Call-back requests']);
  });

  it('a clash, answers to fill in, or a part not on the shelf go to the Shelf screen', async () => {
    const h = harness();
    for (const part of ['Opening hours rule', 'Fees answers', 'Weather']) {
      const refused = await h.gateway.propose('add_shelf_part', 'Bearer x', {
        part,
      });
      expect(refused).toHaveProperty('refused');
    }
    expect((await h.onBot()).waiting).toEqual([]);
  });

  it('save_part saves a list to Your parts; find_shelf_parts looks', async () => {
    const h = harness();
    const { receipt } = await h.approve('save_part', {
      kind: 'list',
      name: 'Call-back bookings',
    });
    expect(receipt).toMatchObject({ ok: true, part: { kind: 'your_parts' } });
    const found = (await h.gateway.tool('find_shelf_parts', 'Bearer x', {
      query: 'call-back',
    })) as any;
    expect(found.parts.map((p: any) => p.part)).toEqual(
      expect.arrayContaining(['Call-back requests', 'Call-back bookings']),
    );
  });
});
