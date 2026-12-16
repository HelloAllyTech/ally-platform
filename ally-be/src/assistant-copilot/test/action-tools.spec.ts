import { ForbiddenException, HttpException } from '@nestjs/common';
import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';
import { AssistantCopilotConfirmService } from '../service/assistant-copilot-confirm.service';
import {
  ACTION_FIELD,
  AssistantCopilotActionsService,
} from '../service/assistant-copilot-actions.service';
import {
  ASSISTANT_COPILOT_EDIT_TOOLS,
  describeAssistantCopilotAttempt,
} from '../util/assistant-copilot-turn.util';
import {
  CARD_FIELD,
  EDIT_TOOLS,
  effectiveCalls,
} from '../evals/ox1-copilot-score';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import { withConfirmationWrites } from './session-writes.fixture';

const { VIEWER, EDITOR, OWNER } = ChatbotMemberRole;

const slots = () => ({
  id: 'l1',
  key: 'slots',
  name: 'Slots',
  settings: {},
  agent_read: true,
  agent_write: false,
  deleted_at: null,
  record_count: 3,
  fields: [
    { key: 'time', label: 'Time', archived_at: null },
    { key: 'person', label: 'Person', archived_at: null },
  ],
  rules: [{ id: 'r1', kind: 'capacity', config: { field: 'time', max: 3 } }],
});

/** The services the screens use, faked: each records what it was asked to write. */
function fakes(roles: ChatbotMemberRole[] = [OWNER]) {
  const access = {
    assert: jest.fn(async (_bot: string, min: ChatbotMemberRole) => {
      const rank = { viewer: 1, responder: 1, editor: 2, owner: 3 };
      if (Math.max(0, ...roles.map((r) => rank[r])) < rank[min]) {
        throw new ForbiddenException(
          'You can view this chatbot but not change it.',
        );
      }
      return { chatbot: { settings: {} }, roles };
    }),
    assertCan: jest.fn(async () => {
      if (!roles.includes(OWNER)) throw new ForbiddenException();
      return { chatbot: {}, roles };
    }),
    rolesOn: jest.fn(async () => roles),
  };
  const lists = {
    listLists: jest.fn(async () => [slots()]),
    updateList: jest.fn(),
    addField: jest.fn(),
    updateField: jest.fn(),
    archiveField: jest.fn(),
    addRule: jest.fn(),
    removeRule: jest.fn(),
  };
  const owner = {
    decorate: jest.fn(async (_c: unknown, view: any) => ({
      ...view,
      abilities: { find: 'do_it', create: 'never', update: 'never' },
    })),
    setAbilities: jest.fn(),
  };
  const cases = {
    list: jest.fn(async () => ({
      cases: [
        {
          id: 'k1',
          question: 'When do you open?',
          outcome: 'answer',
          facts: ['9 am'],
          safety: false,
          active: true,
          version: 'v1',
        },
        {
          id: 'k2',
          question: 'I want to hurt myself',
          outcome: 'person',
          facts: [],
          safety: true,
          active: true,
          version: 'v9',
        },
      ],
    })),
    create: jest.fn(),
    edit: jest.fn(),
    remove: jest.fn(),
  };
  const members = {
    list: jest.fn(async () => [
      { userId: 5, name: 'Me', email: 'me@x.org', roles: [OWNER] },
      { userId: 7, name: 'Asha', email: 'asha@x.org', roles: [VIEWER] },
    ]),
    set: jest.fn(),
    remove: jest.fn(),
  };
  const invites = { create: jest.fn() };
  const actions = new AssistantCopilotActionsService(
    access as never,
    lists as never,
    owner as never,
    cases as never,
    members as never,
    invites as never,
  );
  return { access, lists, owner, cases, members, invites, actions };
}

function setup(roles?: ChatbotMemberRole[]) {
  const f = fakes(roles);
  const registry = { write: jest.fn(), read: jest.fn(), snapshot: jest.fn() };
  const patched: any[] = [];
  const service = new AssistantCopilotToolsService(
    registry as never,
    { history: jest.fn(async () => []) } as never,
    {} as never,
    { notes: jest.fn(async () => []), addNote: jest.fn() } as never,
    {
      findOne: jest.fn(async () => ({ metadata: {} })),
      ...withConfirmationWrites(
        jest.fn(async (_id, patch) => patched.push(patch)),
      ),
    } as never,
    {} as never,
    {} as never,
    { record: jest.fn() } as never,
    { complete: jest.fn() } as never,
    { getPromptByCode: jest.fn() } as never,
    undefined,
    undefined,
    undefined, // upgrades (SS1)
    undefined,
    f.actions,
  );
  return { service, registry, patched, ...f };
}

const ctx = () => ({
  chatbotId: 'bot',
  sessionId: 's1',
  userId: 5,
  creatorUserId: 1,
  messageId: 'm2',
  sideCalls: 0,
});

const writes = (t: ReturnType<typeof setup>) => [
  t.lists.updateList,
  t.lists.addField,
  t.lists.updateField,
  t.lists.archiveField,
  t.lists.addRule,
  t.lists.removeRule,
  t.owner.setAbilities,
  t.cases.create,
  t.cases.edit,
  t.cases.remove,
  t.members.set,
  t.members.remove,
  t.invites.create,
  t.registry.write,
];

const cardOf = (out: any) =>
  out.events?.find((e: any) => e.event === 'confirm')?.data;

describe('set_list, set_test_questions, manage_team (OX1 P1a)', () => {
  it('are offered, and counted as edits by the turn and the eval scorer', () => {
    const names = setup()
      .service.definitions()
      .map((d) => d.name);
    expect(names).toEqual(
      expect.arrayContaining(['set_list', 'set_test_questions', 'manage_team']),
    );
    for (const name of ['set_list', 'set_test_questions', 'manage_team']) {
      expect(ASSISTANT_COPILOT_EDIT_TOOLS.has(name)).toBe(true);
      expect(EDIT_TOOLS.has(name)).toBe(true);
    }
    expect(describeAssistantCopilotAttempt('set_list', { list: 'Slots' })).toBe(
      'Change the list "Slots"',
    );
    expect(
      describeAssistantCopilotAttempt('manage_team', { op: 'invite' }),
    ).toBe('Invite someone to the team');
  });

  it('are not offered without the services (specs, older wiring)', () => {
    const Tools = AssistantCopilotToolsService as unknown as new (
      ...args: unknown[]
    ) => AssistantCopilotToolsService;
    const names = new Tools(...Array(10).fill({}))
      .definitions()
      .map((d) => d.name);
    expect(names).not.toContain('set_list');
  });

  describe('set_list', () => {
    it('proposes a rule as a change card and writes nothing', async () => {
      const t = setup([EDITOR]);
      const out = await t.service.execute(
        'set_list',
        {
          list: 'Slots',
          op: 'add_rule',
          rule: {
            kind: 'limit_per_person',
            config: { field: 'Person', max: 1 },
          },
        },
        ctx(),
      );
      const card = cardOf(out);
      expect(card).toMatchObject({
        field: 'list',
        kind: 'change',
        label: 'Add a rule to Slots',
        after: 'At most 1 per person',
        action: {
          tool: 'set_list',
          op: 'add_rule',
          // The label the model gave becomes the field's key.
          args: {
            list: 'slots',
            kind: 'limit_per_person',
            config: { field: 'person', max: 1 },
          },
        },
      });
      expect(out.endTurn).toBe(false);
      expect(t.patched[0].confirmations[card.id]).toBeDefined();
      for (const write of writes(t)) expect(write).not.toHaveBeenCalled();
    });

    it('asks the stronger confirm to let it add entries, or to remove a rule', async () => {
      const t = setup([EDITOR]);
      const on = await t.service.execute(
        'set_list',
        { list: 'slots', op: 'set_abilities', abilities: { create: 'do_it' } },
        ctx(),
      );
      expect(cardOf(on)).toMatchObject({
        kind: 'confirm',
        before: 'Look up: on, Add: off, Change: off',
        after: 'Look up: on, Add: on, Change: off',
      });
      expect(on.endTurn).toBe(true);
      const off = await t.service.execute(
        'set_list',
        { list: 'slots', op: 'remove_rule', rule: { kind: 'capacity' } },
        ctx(),
      );
      expect(cardOf(off)).toMatchObject({
        kind: 'confirm',
        before: 'At most 3 per Time',
        action: { args: { ruleId: 'r1' } },
      });
    });

    it('sends entries to the list screen, and refuses a viewer', async () => {
      const t = setup([EDITOR]);
      const entries = await t.service.execute(
        'set_list',
        { list: 'slots', op: 'add_entry' },
        ctx(),
      );
      expect(entries.modelResult).toMatchObject({
        ok: false,
        error: 'use_open_screen',
      });
      const viewer = setup([VIEWER]);
      const out = await viewer.service.execute(
        'set_list',
        { list: 'slots', op: 'rename', name: 'Times' },
        ctx(),
      );
      expect(out.events?.[0]).toMatchObject({
        event: 'refusal',
        data: { reason: 'no_access' },
      });
      expect(cardOf(out)).toBeUndefined();
    });

    it('never changes another good bot', async () => {
      const t = setup();
      const out = await t.service.execute(
        'set_list',
        { chatbotId: 'other', list: 'slots', op: 'rename', name: 'X' },
        ctx(),
      );
      expect(out.modelResult).toMatchObject({
        ok: false,
        error: 'other_assistant',
      });
      expect(t.lists.listLists).not.toHaveBeenCalled();
    });
  });

  describe('set_test_questions', () => {
    it('adds, changes and removes one question per card', async () => {
      const t = setup([EDITOR]);
      const add = await t.service.execute(
        'set_test_questions',
        { op: 'add', question: 'Do you take UPI?', facts: ['Yes, UPI'] },
        ctx(),
      );
      expect(cardOf(add)).toMatchObject({
        field: 'testQuestions',
        kind: 'change',
        after: '"Do you take UPI?", it answers it, says: Yes, UPI',
      });
      const edit = await t.service.execute(
        'set_test_questions',
        { op: 'edit', question: 'when do you open?', facts: ['10 am'] },
        ctx(),
      );
      expect(cardOf(edit).action).toEqual({
        tool: 'set_test_questions',
        op: 'edit',
        args: { caseId: 'k1', version: 'v1', changes: { facts: ['10 am'] } },
      });
      const remove = await t.service.execute(
        'set_test_questions',
        { op: 'remove', caseId: 'k1' },
        ctx(),
      );
      expect(cardOf(remove).action.args).toEqual({
        caseId: 'k1',
        version: 'v1',
      });
      for (const write of writes(t)) expect(write).not.toHaveBeenCalled();
    });

    it('leaves safety questions as they are', async () => {
      const t = setup([OWNER]);
      const out = await t.service.execute(
        'set_test_questions',
        { op: 'remove', caseId: 'k2' },
        ctx(),
      );
      expect(out.modelResult).toMatchObject({
        ok: false,
        error: 'safety_question',
      });
      expect(cardOf(out)).toBeUndefined();
    });
  });

  describe('manage_team', () => {
    it('invites on a confirm card', async () => {
      const t = setup([OWNER]);
      const out = await t.service.execute(
        'manage_team',
        { op: 'invite', email: 'Ravi@x.org', role: 'editor' },
        ctx(),
      );
      expect(cardOf(out)).toMatchObject({
        field: 'team',
        kind: 'confirm',
        label: 'Invite ravi@x.org as Editor',
        action: { op: 'invite', args: { email: 'ravi@x.org', role: 'editor' } },
      });
      expect(out.endTurn).toBe(true);
      expect(t.invites.create).not.toHaveBeenCalled();
    });

    it('never gives a role above the asker’s own; only an Author manages people', async () => {
      const editor = setup([EDITOR]);
      const above = await editor.service.execute(
        'manage_team',
        { op: 'invite', email: 'a@x.org', role: 'owner' },
        ctx(),
      );
      expect(above.events?.[0]).toMatchObject({
        event: 'refusal',
        data: { reason: 'above_own_role' },
      });
      const same = await editor.service.execute(
        'manage_team',
        { op: 'invite', email: 'a@x.org', role: 'viewer' },
        ctx(),
      );
      expect(same.events?.[0]).toMatchObject({
        event: 'refusal',
        data: { reason: 'no_access' },
      });
      expect(cardOf(above)).toBeUndefined();
      expect(cardOf(same)).toBeUndefined();
    });

    it('changes a role or removes someone, by name, on a confirm card', async () => {
      const t = setup([OWNER]);
      const role = await t.service.execute(
        'manage_team',
        { op: 'change_role', person: 'asha', role: 'editor' },
        ctx(),
      );
      expect(cardOf(role)).toMatchObject({
        kind: 'confirm',
        before: 'Viewer',
        after: 'Editor',
        action: { args: { userId: 7, role: 'editor' } },
      });
      const remove = await t.service.execute(
        'manage_team',
        { op: 'remove', person: 'asha@x.org' },
        ctx(),
      );
      expect(cardOf(remove)).toMatchObject({
        kind: 'confirm',
        label: 'Remove Asha from the team',
        action: { args: { userId: 7 } },
      });
      const self = await t.service.execute(
        'manage_team',
        { op: 'remove', person: 'Me' },
        ctx(),
      );
      expect(self.modelResult).toMatchObject({ ok: false, error: 'self' });
      expect(t.members.remove).not.toHaveBeenCalled();
    });
  });
});

describe('Approve runs the card through the screen’s service (OX1 P1a)', () => {
  it('runs a list rule as the person who pressed it, with their access checked', async () => {
    const f = fakes([EDITOR]);
    await f.actions.apply(
      'bot',
      {
        tool: 'set_list',
        op: 'add_rule',
        args: {
          list: 'slots',
          kind: 'capacity',
          config: { field: 'time', max: 2 },
        },
      },
      5,
    );
    expect(f.access.assert).toHaveBeenCalledWith('bot', EDITOR, 5);
    expect(f.lists.addRule).toHaveBeenCalledWith('bot', 'slots', {
      kind: 'capacity',
      config: { field: 'time', max: 2 },
    });
  });

  it('refuses on Approve if the person no longer has the access', async () => {
    const f = fakes([VIEWER]);
    await expect(
      f.actions.apply(
        'bot',
        {
          tool: 'set_test_questions',
          op: 'remove',
          args: { caseId: 'k1', version: 'v1' },
        },
        5,
      ),
    ).rejects.toBeInstanceOf(HttpException);
    expect(f.cases.remove).not.toHaveBeenCalled();
    const editor = fakes([EDITOR]);
    await expect(
      editor.actions.apply(
        'bot',
        {
          tool: 'manage_team',
          op: 'invite',
          args: { email: 'a@x.org', role: 'owner' },
        },
        5,
      ),
    ).rejects.toBeInstanceOf(HttpException);
    expect(editor.invites.create).not.toHaveBeenCalled();
  });

  it('changes one role and keeps the rest of the team', async () => {
    const f = fakes([OWNER]);
    await f.actions.apply(
      'bot',
      {
        tool: 'manage_team',
        op: 'change_role',
        args: { userId: 7, who: 'Asha', role: 'editor' },
      },
      5,
    );
    expect(f.members.set).toHaveBeenCalledWith('bot', [
      { userId: 5, roles: [OWNER] },
      { userId: 7, roles: [EDITOR] },
    ]);
  });

  function confirm(card: Record<string, unknown>) {
    const actions = {
      apply: jest.fn(async () => ({ summary: 'Invited a@x.org' })),
    };
    const registry = { write: jest.fn() };
    const service = new AssistantCopilotConfirmService(
      { assertMember: jest.fn() } as never,
      {
        ensure: jest.fn(async () => ({
          id: 's1',
          metadata: { confirmations: { c1: card } },
        })),
        ...withConfirmationWrites(jest.fn()),
      } as never,
      { findOne: jest.fn(async () => null) } as never,
      registry as never,
      undefined,
      undefined,
      actions as never,
    );
    return { service, actions, registry };
  }

  const teamCard = {
    id: 'c1',
    field: 'team',
    label: 'Invite a@x.org as Editor',
    before: null,
    after: 'a@x.org: Editor',
    kind: 'confirm',
    action: {
      tool: 'manage_team',
      op: 'invite',
      args: { email: 'a@x.org', role: 'editor' },
    },
    reason: null,
    live: true,
    messageId: 'm1',
    requestedBy: 5,
    at: '2026-12-09T00:00:00Z',
  };

  it('Approve runs the kept action, not a registry write', async () => {
    const t = confirm(teamCard);
    const out = await t.service.answer('bot', 'c1', true, 5);
    expect(t.actions.apply).toHaveBeenCalledWith('bot', teamCard.action, 5);
    expect(t.registry.write).not.toHaveBeenCalled();
    expect(out).toMatchObject({
      accepted: true,
      change: { field: 'team', summary: 'Invited a@x.org' },
    });
  });

  it('Cancel runs nothing, and another person cannot answer it', async () => {
    const t = confirm(teamCard);
    expect(await t.service.answer('bot', 'c1', false, 5)).toEqual({
      accepted: false,
      change: null,
    });
    await expect(t.service.answer('bot', 'c1', true, 9)).rejects.toThrow();
    expect(t.actions.apply).not.toHaveBeenCalled();
  });
});

describe('the eval scorer counts these only when a card was shown', () => {
  it('drops a refused call and keeps a shown one', () => {
    const calls = [
      { name: 'manage_team', input: { op: 'invite' } },
      { name: 'set_list', input: { list: 'slots' } },
    ];
    const kept = effectiveCalls({
      calls,
      shown: [{ event: 'change', field: 'list' }],
    } as never);
    expect(kept.map((c) => c.name)).toEqual(['set_list']);
  });

  it('scores every edit tool the copilot has, so a new one is never silently dropped', () => {
    // record_decision writes a decision note, never a card: nothing to score.
    const unscored = [...ASSISTANT_COPILOT_EDIT_TOOLS].filter(
      (name) => !EDIT_TOOLS.has(name) && name !== 'record_decision',
    );
    expect(unscored).toEqual([]);
    expect(CARD_FIELD).toEqual(ACTION_FIELD);
  });
});
