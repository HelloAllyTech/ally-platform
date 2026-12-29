import { CopilotEvalStores } from 'src/assistant-copilot/eval/sandbox/copilot-eval-stores';
import { AF1_HELPLINE } from 'src/assistant-copilot/eval/cases/af1-bots';
import type { CopilotEvalBot } from 'src/assistant-copilot/eval/type/copilot-eval.type';
import { CopilotSandboxes, type CopilotCoreDeps } from '../copilot-deps';
import { CopilotGatewayService } from '../copilot-gateway.service';
import { LIST_TOOLS } from '../screen-tools/list-tools';

/**
 * AF2 step 4: the Lists screen's tools over one eval sandbox, through the gateway itself: a card
 * first (nothing written), the write only from that card at its before-value, a receipt from a
 * read-back, and Undo as the inverse card.
 */
const BOT: CopilotEvalBot = {
  ...AF1_HELPLINE,
  lists: [
    {
      key: 'sessions',
      name: 'Sessions',
      fields: [
        { key: 'person', label: 'Person', type: 'relation' },
        { key: 'date', label: 'Date', type: 'date', required: true },
        { key: 'slot', label: 'Slot', type: 'text' },
      ],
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
  } as unknown as CopilotCoreDeps;
  const sandboxes = new CopilotSandboxes();
  sandboxes.enter('run', deps);
  const claims = {
    kind: 'copilot_run',
    userId: stores.userId,
    chatbotId: stores.chatbotId,
    threadId: 'thread',
    runId: 'r1',
    tools: ['read_history', 'undo_change', ...LIST_TOOLS],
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
  const list = async (key = 'sessions') =>
    (await stores.lists.all(stores.chatbotId)).find((l) => l.key === key);
  const undoLast = async () => {
    const history = (await gateway.tool('read_history', 'Bearer x', {})) as any;
    return approve('undo_change', { event_id: history.changes[0].event_id });
  };
  return { stores, gateway, approve, list, undoLast };
}

describe('AF2 list tools (gateway over the eval sandbox)', () => {
  it('set_list: rename is a card first, then a read-back, then Undo puts it back once', async () => {
    const h = harness();
    const card = await h.gateway.propose('set_list', 'Bearer x', {
      list: 'Sessions',
      name: 'Bookings',
    });
    expect(card).toMatchObject({
      ok: true,
      before: 'Sessions',
      after: 'Bookings',
    });
    expect((await h.list())!.name).toBe('Sessions');
    const { receipt } = await h.approve('set_list', {
      list: 'sessions',
      name: 'Bookings',
    });
    expect(receipt).toMatchObject({
      ok: true,
      part: { kind: 'list', key: 'sessions' },
      checks: [{ check_id: 'read_back_is_the_card', ok: true }],
      undo: { available: true },
    });
    expect((await h.list())!.name).toBe('Bookings');
    expect(h.stores.changedFields()).toContain('list');

    const undo = await h.undoLast();
    expect(undo.card).toMatchObject({
      ok: true,
      before: 'Bookings',
      after: 'Sessions',
    });
    expect(undo.receipt.undoes).toBe(receipt.receipt_id);
    expect((await h.list())!.name).toBe('Sessions');
    const again = await h.gateway.propose('undo_change', 'Bearer x', {
      event_id: receipt.receipt_id,
    });
    expect(again).toMatchObject({ code: 'already_undone' });
  });

  it('set_list_field: add, edit and remove a detail; a wrong type is never a card', async () => {
    const h = harness();
    const bad = await h.gateway.propose('set_list_field', 'Bearer x', {
      list: 'sessions',
      op: 'add',
      value: { label: 'Mood', type: 'colour' },
    });
    expect(bad).toMatchObject({ code: 'wrong_shape' });
    const add = await h.approve('set_list_field', {
      list: 'sessions',
      op: 'add',
      value: JSON.stringify({ label: 'Phone', type: 'phone', private: true }),
    });
    expect(add.receipt.checks[0].ok).toBe(true);
    const phone = (await h.list())!.fields.find((f) => f.key === 'phone')!;
    expect(phone.privacy).toEqual({ masked: true });

    const edit = await h.approve('set_list_field', {
      list: 'sessions',
      op: 'edit',
      field: 'Slot',
      value: { label: 'Time slot', required: true },
    });
    expect(edit.card).toMatchObject({ after: 'Time slot (text, required)' });
    expect(edit.receipt.checks[0].ok).toBe(true);

    const fills = await h.approve('set_list_field', {
      list: 'sessions',
      op: 'edit',
      field: 'Date',
      value: { bot_fills: false },
    });
    expect(fills.card).toMatchObject({
      after: "Date (date, required, the bot doesn't fill it in)",
    });
    expect(fills.receipt.checks[0].ok).toBe(true);

    const remove = await h.approve('set_list_field', {
      list: 'sessions',
      op: 'remove',
      field: 'phone',
    });
    expect((remove.card as any).card.kind).toBe('confirm');
    expect(remove.receipt.checks[0].ok).toBe(true);
    expect(
      (await h.list())!.fields.find((f) => f.key === 'phone')!.archived_at,
    ).toBeTruthy();
  });

  it('set_list_rule: one per person needs whose entry it is; a capacity rule is undone by its id', async () => {
    const h = harness();
    const early = await h.gateway.propose('set_list_rule', 'Bearer x', {
      list: 'sessions',
      value: { kind: 'limit_per_person', max: 1 },
    });
    expect(early).toMatchObject({ code: 'refused' });

    const who = await h.approve('set_list', {
      list: 'sessions',
      op: 'identity',
      field: 'Person',
    });
    expect(who.receipt.checks[0].ok).toBe(true);
    const slotIsNotAPerson = await h.gateway.propose('set_list', 'Bearer x', {
      list: 'sessions',
      field: 'Slot',
    });
    expect(slotIsNotAPerson).toMatchObject({ code: 'wrong_shape' });

    const one = await h.approve('set_list_rule', {
      list: 'sessions',
      value: { kind: 'limit_per_person', max: 1 },
    });
    expect(one.receipt.checks[0].ok).toBe(true);
    // The plan's typed parts, as strict output sends them (no JSON value).
    const cap = await h.approve('set_list_rule', {
      list: 'sessions',
      op: 'add',
      kind: 'capacity',
      field: 'Slot',
      max: 3,
    });
    expect(cap.card).toMatchObject({ after: 'At most 3 per Slot' });
    expect(cap.receipt.undo.available).toBe(true);
    expect((await h.list())!.rules).toHaveLength(2);
    const undo = await h.undoLast();
    expect((undo.card as any).card.kind).toBe('confirm');
    expect(undo.receipt.checks[0].ok).toBe(true);
    expect((await h.list())!.rules.map((r) => r.kind)).toEqual([
      'limit_per_person',
    ]);
  });

  it('set_list_abilities: opening Add asks the stronger confirm; a stale card is refused', async () => {
    const h = harness();
    const card = await h.gateway.propose('set_list_abilities', 'Bearer x', {
      list: 'sessions',
      value: { look_up: 'on', add: 'on' },
    });
    expect(card).toMatchObject({ ok: true });
    expect((card as any).card.kind).toBe('confirm');
    // Someone renames the list on the Lists screen before Approve.
    await h.stores.lists.update(h.stores.chatbotId, 1, 'sessions', {
      name: 'Visits',
    });
    const late = await h.gateway.tool(
      'set_list_abilities',
      'Bearer x',
      { confirmation_id: card.confirmation_id, before_hash: card.before_hash },
      'late',
    );
    expect(late).toMatchObject({ code: 'stale' });
    expect((await h.list())!.abilities.create).toBe('never');
  });

  it('S-98: a new per-person limit replaces the old one and keeps when it counts', async () => {
    const h = harness();
    await h.approve('set_list', {
      list: 'sessions',
      op: 'identity',
      field: 'Person',
    });
    // As a template installs it: counted only while the entry is live.
    const where = { field: 'slot', in: ['morning'] };
    await h.stores.lists.addRule(h.stores.chatbotId, 1, 'sessions', {
      kind: 'limit_per_person',
      config: { field: 'person', max: 1, where },
    } as any);
    const three = await h.approve('set_list_rule', {
      list: 'sessions',
      value: { kind: 'limit_per_person', max: 3 },
    });
    expect(three.receipt.checks[0].ok).toBe(true);
    const limits = (await h.list())!.rules.filter(
      (r) => r.kind === 'limit_per_person',
    );
    expect(limits).toHaveLength(1);
    expect(limits[0].config).toMatchObject({ max: 3, where });
    const same = await h.gateway.propose('set_list_rule', 'Bearer x', {
      list: 'sessions',
      value: { kind: 'limit_per_person', max: 3 },
    });
    expect(same).toMatchObject({ code: 'unchanged' });
    await h.undoLast();
    const back = (await h.list())!.rules.filter(
      (r) => r.kind === 'limit_per_person',
    );
    expect(back.map((r) => (r.config as any).max)).toEqual([1]);
  });

  it('create_list: makes a list with its details; Undo deletes it while it is empty', async () => {
    const h = harness();
    const made = await h.approve('create_list', {
      name: 'Waiting list',
      value: JSON.stringify([
        { label: 'Name', type: 'text', required: true },
        'Reason',
      ]),
    });
    expect(made.card).toMatchObject({
      after: 'Waiting list: Name (text, required), Reason (text)',
    });
    expect(made.receipt.checks[0].ok).toBe(true);
    expect(await h.list('waiting_list')).toBeTruthy();
    const dup = await h.gateway.propose('create_list', 'Bearer x', {
      name: 'waiting list',
    });
    expect(dup).toMatchObject({ code: 'unchanged' });
    const undo = await h.undoLast();
    expect(undo.receipt.checks[0].ok).toBe(true);
    expect(await h.list('waiting_list')).toBeUndefined();
  });

  it('SV3-20: a booking list gets its person and a typed time; a limit per person then works (E-25, E-6)', async () => {
    const h = harness();
    const made = await h.approve('create_list', {
      name: 'Workshop bookings',
      person: true,
      value: JSON.stringify(['Time', 'Notes']),
    });
    expect(made.card).toMatchObject({
      after:
        'Workshop bookings: Person (relation, required), Time (datetime), Notes (long_text)',
    });
    expect(made.receipt.checks[0].ok).toBe(true);
    const one = await h.approve('set_list_rule', {
      list: 'workshop_bookings',
      value: { kind: 'limit_per_person', max: 1 },
    });
    expect(one.receipt.checks[0].ok).toBe(true);
  });

  it('SV3-22: "30 seats" counts per the one time detail; with none, says what to add', async () => {
    const h = harness();
    const seats = await h.gateway.propose('set_list_rule', 'Bearer x', {
      list: 'sessions',
      value: { kind: 'capacity', max: 30 },
    });
    expect(seats).toMatchObject({ after: 'At most 30 per Date' });
    await h.approve('create_list', { name: 'Volunteers', value: '["Name"]' });
    const none = await h.gateway.propose('set_list_rule', 'Bearer x', {
      list: 'volunteers',
      value: { kind: 'capacity', max: 30 },
    });
    expect(JSON.stringify(none)).toContain(
      'Places are counted per time or session',
    );
  });

  it('S-96: a list the Copilot makes can then take entries from the bot', async () => {
    const h = harness();
    await h.approve('create_list', {
      name: 'Bookings',
      value: JSON.stringify([
        { label: 'Day', type: 'date', required: true },
        { label: 'Staff note', type: 'text', agent_write: false },
        'Reason',
      ]),
    });
    const made = (await h.list('bookings'))!;
    const fills = Object.fromEntries(
      made.fields.map((f: any) => [f.key, f.agent_write]),
    );
    expect(fills).toEqual({ day: true, staff_note: false, reason: true });
    const card = await h.gateway.propose('set_list_abilities', 'Bearer x', {
      list: 'bookings',
      value: { add: 'on' },
    });
    expect(card).toMatchObject({ ok: true });
  });
});
