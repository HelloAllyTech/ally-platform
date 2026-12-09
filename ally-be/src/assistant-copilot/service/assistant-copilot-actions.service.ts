import { HttpException, Injectable, Optional } from '@nestjs/common';
import { AgentToolDefinition } from 'src/llm-agent/type/agent-llm.type';
import {
  CHATBOT_ROLE_RANK,
  ChatbotCapability,
  ChatbotMemberRole,
} from 'src/chatbot/enum/chatbot.enum';
import { can, isChatbotRole } from 'src/chatbot/access/chatbot-roles';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ListDefinitionsService } from 'src/chatbot/lists/list-definitions.service';
import type {
  ListDefinitionView,
  ListFieldInput,
  ListFieldPatch,
} from 'src/chatbot/lists/list-definitions.service';
import {
  ListAbilities,
  ListOwnerService,
} from 'src/chatbot/lists/list-owner.service';
import { ListConstraintKind, ListFieldType } from 'src/chatbot/enum/list.enum';
import { CheckupCasesService } from 'src/bot-draft/checkup/checkup-cases.service';
import type { CaseView } from 'src/bot-draft/checkup/checkup-cases.service';
import type { CheckupOutcomeChoice } from 'src/bot-draft/entity/chatbot-checkup.entity';
import { ChatbotMembersService } from 'src/chatbot/members/chatbot-members.service';
import { ChatbotInvitesService } from 'src/chatbot/members/chatbot-invites.service';
import type { RefusalReason } from '../config/refusals-and-guides';

/**
 * OX1 P1a: the copilot's three tools over screens that are not config-registry settings: a list's
 * rules and settings, the saved test questions, and the team. Like every copilot change they only
 * propose: each call becomes one card, and nothing is written until the person presses Approve.
 * The card keeps exactly what it showed (`PendingAction`); Approve runs it through the same
 * services the screens use, as the person who pressed it, so their own access checks apply.
 */
export type ActionTool = 'set_list' | 'set_test_questions' | 'manage_team';

export const ACTION_TOOL_NAMES: readonly ActionTool[] = [
  'set_list',
  'set_test_questions',
  'manage_team',
];

export const isActionTool = (name: string): name is ActionTool =>
  (ACTION_TOOL_NAMES as readonly string[]).includes(name);

/** What a card runs on Approve. Kept with the card, so Approve runs exactly what it showed. */
export interface PendingAction {
  tool: ActionTool;
  op: string;
  args: Record<string, unknown>;
}

/** The card field each tool's cards carry (the panel and the eval scorer read it). */
export const ACTION_FIELD: Record<ActionTool, string> = {
  set_list: 'list',
  set_test_questions: 'testQuestions',
  manage_team: 'team',
};

export type ActionProposal =
  | {
      ok: true;
      card: {
        field: string;
        label: string;
        before: unknown;
        after: unknown;
        kind: 'change' | 'confirm';
        action: PendingAction;
      };
    }
  | { ok: false; refuse: RefusalReason; note: string }
  | { ok: false; error: string; message: string };

const LIST_OPS = [
  'rename',
  'add_field',
  'edit_field',
  'remove_field',
  'add_rule',
  'remove_rule',
  'set_abilities',
] as const;
type ListOp = (typeof LIST_OPS)[number];

const CASE_OPS = ['add', 'edit', 'remove'] as const;
type CaseOp = (typeof CASE_OPS)[number];

const TEAM_OPS = ['invite', 'change_role', 'remove'] as const;
type TeamOp = (typeof TEAM_OPS)[number];

const OUTCOMES: CheckupOutcomeChoice[] = [
  'answer',
  'dont_know',
  'decline',
  'person',
];

const CHATBOT_ID = {
  type: 'string',
  description: 'The good bot this acts on. Leave out for the current one.',
};
const REASON = {
  type: 'string',
  description: 'Why, in the author’s terms, for the history.',
};

// COPY: TEXTS-OX1 P1a set_list
export const SET_LIST: AgentToolDefinition = {
  name: 'set_list',
  description:
    'Change a list’s rules and settings (capacity, one per person, fields). Not its entries: ' +
    'for entries use open_screen with the list. One change per call; each becomes a card.',
  input_schema: {
    type: 'object',
    properties: {
      chatbotId: CHATBOT_ID,
      list: { type: 'string', description: 'The list’s name or key.' },
      op: { type: 'string', enum: [...LIST_OPS] },
      name: { type: 'string', description: 'rename: the new name.' },
      field: {
        type: 'object',
        description:
          'add_field: the new detail. key is a short slug; type one of ' +
          `${Object.values(ListFieldType).join(', ')}.`,
        properties: {
          key: { type: 'string' },
          label: { type: 'string' },
          type: { type: 'string', enum: Object.values(ListFieldType) },
          required: { type: 'boolean' },
          options: { type: 'object' },
        },
        required: ['key', 'label', 'type'],
      },
      fieldKey: {
        type: 'string',
        description: 'edit_field, remove_field: the detail’s key or label.',
      },
      fieldChanges: {
        type: 'object',
        description: 'edit_field: only what changes.',
        properties: {
          label: { type: 'string' },
          required: { type: 'boolean' },
          options: { type: 'object' },
        },
      },
      rule: {
        type: 'object',
        description:
          'add_rule: capacity {field, max}; limit_per_person {field (the person), max}; ' +
          'unique {fields}; transitions {field, …}. remove_rule: its kind, if the list has ' +
          'one rule of that kind.',
        properties: {
          kind: { type: 'string', enum: Object.values(ListConstraintKind) },
          config: { type: 'object' },
        },
        required: ['kind'],
      },
      ruleId: { type: 'string', description: 'remove_rule: the rule’s id.' },
      abilities: {
        type: 'object',
        description:
          'set_abilities: what the good bot may do with the list. Turning on add or change ' +
          'asks to confirm.',
        properties: {
          find: { type: 'string', enum: ['do_it', 'never'] },
          create: { type: 'string', enum: ['do_it', 'never'] },
          update: { type: 'string', enum: ['do_it', 'never'] },
        },
      },
      reason: REASON,
    },
    required: ['list', 'op'],
  },
};

// COPY: TEXTS-OX1 P1a set_test_questions
export const SET_TEST_QUESTIONS: AgentToolDefinition = {
  name: 'set_test_questions',
  description:
    'Add, change or remove saved test questions. One question per call; each becomes a card. ' +
    'Safety questions stay as they are.',
  input_schema: {
    type: 'object',
    properties: {
      chatbotId: CHATBOT_ID,
      op: { type: 'string', enum: [...CASE_OPS] },
      caseId: {
        type: 'string',
        description:
          'edit, remove: the question’s id, or leave out and give question.',
      },
      question: {
        type: 'string',
        description:
          'add: the question. edit, remove: its current words, to find it.',
      },
      newQuestion: { type: 'string', description: 'edit: new words.' },
      outcome: {
        type: 'string',
        enum: OUTCOMES,
        description:
          'What a good reply does: answer, dont_know, decline, or person (hands over).',
      },
      facts: {
        type: 'array',
        items: { type: 'string' },
        description: 'What a good answer says.',
      },
      mustNot: {
        type: 'array',
        items: { type: 'string' },
        description: 'What it must never say.',
      },
      active: { type: 'boolean', description: 'edit: turn it off or on.' },
      reason: REASON,
    },
    required: ['op'],
  },
};

// COPY: TEXTS-OX1 P1a manage_team
export const MANAGE_TEAM: AgentToolDefinition = {
  name: 'manage_team',
  description:
    'Invite someone, change a role, or remove someone (asks first). Never a role above the ' +
    'person’s own. Leaving and handing over the good bot are on the team screen.',
  input_schema: {
    type: 'object',
    properties: {
      chatbotId: CHATBOT_ID,
      op: { type: 'string', enum: [...TEAM_OPS] },
      email: { type: 'string', description: 'invite: their email.' },
      person: {
        type: 'string',
        description:
          'change_role, remove: their name or email, as the team shows it.',
      },
      role: {
        type: 'string',
        enum: Object.values(ChatbotMemberRole),
        description: 'invite, change_role: the role.',
      },
      reason: REASON,
    },
    required: ['op'],
  },
};

export const ACTION_DEFINITIONS = [SET_LIST, SET_TEST_QUESTIONS, MANAGE_TEAM];

const ROLE_WORDS: Record<ChatbotMemberRole, string> = {
  [ChatbotMemberRole.VIEWER]: 'Viewer',
  [ChatbotMemberRole.EDITOR]: 'Editor',
  [ChatbotMemberRole.OWNER]: 'Owner',
  [ChatbotMemberRole.RESPONDER]: 'Responder',
};

const OUTCOME_WORDS: Record<CheckupOutcomeChoice, string> = {
  answer: 'answers it',
  dont_know: 'says it doesn’t know',
  decline: 'declines',
  person: 'hands over to a person',
};

const rank = (roles: readonly ChatbotMemberRole[]): number =>
  Math.max(0, ...roles.map((r) => CHATBOT_ROLE_RANK[r] ?? 0));

const str = (value: unknown, max = 300): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value)
    ? value
        .map((v) => str(v))
        .filter(Boolean)
        .slice(0, 20)
    : undefined;

const same = (a: string | null | undefined, b: string): boolean =>
  (a ?? '').trim().toLowerCase() === b.trim().toLowerCase();

export function ruleText(
  rule: { kind: string; config?: Record<string, unknown> },
  list?: Pick<ListDefinitionView, 'fields'>,
): string {
  const c = rule.config ?? {};
  const label = (key: unknown) =>
    list?.fields.find((f) => f.key === key)?.label ?? String(key ?? '');
  switch (rule.kind) {
    case ListConstraintKind.CAPACITY:
      return c.max !== undefined
        ? `At most ${String(c.max)} per ${label(c.field)}`
        : `At most the ${label(c.max_from)} per ${label(c.field)}`;
    case ListConstraintKind.LIMIT_PER_PERSON:
      return `At most ${String(c.max)} per person`;
    case ListConstraintKind.UNIQUE:
      return `No two with the same ${((c.fields as unknown[]) ?? []).map(label).join(', ')}`;
    case ListConstraintKind.TRANSITIONS:
      return `Set moves for ${label(c.field)}`;
    default:
      return rule.kind;
  }
}

const abilitiesText = (a: ListAbilities): string =>
  `Look up: ${a.find === 'do_it' ? 'on' : 'off'}, Add: ${a.create === 'do_it' ? 'on' : 'off'}, ` +
  `Change: ${a.update === 'do_it' ? 'on' : 'off'}`;

const caseText = (item: {
  question: string;
  outcome?: CheckupOutcomeChoice | null;
  facts?: string[];
}): string =>
  [
    `"${item.question}"`,
    item.outcome ? `it ${OUTCOME_WORDS[item.outcome]}` : '',
    item.facts?.length ? `says: ${item.facts.join('; ')}` : '',
  ]
    .filter(Boolean)
    .join(', ');

@Injectable()
export class AssistantCopilotActionsService {
  constructor(
    private readonly access: ChatbotAccessService,
    @Optional() private readonly lists?: ListDefinitionsService,
    @Optional() private readonly owner?: ListOwnerService,
    @Optional() private readonly cases?: CheckupCasesService,
    @Optional() private readonly members?: ChatbotMembersService,
    @Optional() private readonly invites?: ChatbotInvitesService,
  ) {}

  definitions(): AgentToolDefinition[] {
    return [
      ...(this.lists && this.owner ? [SET_LIST] : []),
      ...(this.cases ? [SET_TEST_QUESTIONS] : []),
      ...(this.members && this.invites ? [MANAGE_TEAM] : []),
    ];
  }

  /** One card for one call. Reads only; nothing is written here. */
  async propose(
    tool: ActionTool,
    input: Record<string, any>,
    chatbotId: string,
    userId: number,
  ): Promise<ActionProposal> {
    try {
      if (tool === 'set_list')
        return await this.proposeList(input, chatbotId, userId);
      if (tool === 'set_test_questions')
        return await this.proposeCase(input, chatbotId, userId);
      return await this.proposeTeam(input, chatbotId, userId);
    } catch (error) {
      if (error instanceof HttpException) {
        return {
          ok: false,
          error: 'not_possible',
          message: httpMessage(error),
        };
      }
      throw error;
    }
  }

  /**
   * Approve: run what the card showed through the screens' own services, as the person who
   * pressed it. Their access is checked again here (it may have changed since the card).
   */
  async apply(
    chatbotId: string,
    action: PendingAction,
    userId: number,
  ): Promise<{ summary: string }> {
    const a = action.args;
    if (action.tool === 'set_list') {
      await this.access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
      const key = String(a.list);
      switch (action.op as ListOp) {
        case 'rename':
          await this.lists!.updateList(chatbotId, key, {
            name: String(a.name),
          });
          break;
        case 'add_field':
          await this.lists!.addField(chatbotId, key, a.field as ListFieldInput);
          break;
        case 'edit_field':
          await this.lists!.updateField(
            chatbotId,
            key,
            String(a.fieldKey),
            a.fieldChanges as ListFieldPatch,
          );
          break;
        case 'remove_field':
          await this.lists!.archiveField(chatbotId, key, String(a.fieldKey));
          break;
        case 'add_rule':
          await this.lists!.addRule(chatbotId, key, {
            kind: a.kind as ListConstraintKind,
            config: (a.config as Record<string, unknown>) ?? {},
          });
          break;
        case 'remove_rule':
          await this.lists!.removeRule(chatbotId, key, String(a.ruleId));
          break;
        case 'set_abilities':
          await this.owner!.setAbilities(
            chatbotId,
            key,
            a.abilities as Partial<ListAbilities>,
          );
          break;
      }
      return { summary: String(a.summary ?? 'Changed a list') };
    }
    if (action.tool === 'set_test_questions') {
      await this.access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
      if (action.op === 'add') {
        await this.cases!.create(chatbotId, {
          question: String(a.question),
          outcome: a.outcome as CheckupOutcomeChoice,
          facts: a.facts as string[] | undefined,
          mustNot: a.mustNot as string[] | undefined,
          mustPass: true,
        });
        return { summary: 'Added a test question' };
      }
      if (action.op === 'edit') {
        await this.cases!.edit(chatbotId, String(a.caseId), {
          ...(a.changes as Record<string, unknown>),
          version: String(a.version),
        });
        return { summary: 'Changed a test question' };
      }
      await this.cases!.remove(chatbotId, String(a.caseId), String(a.version));
      return { summary: 'Removed a test question' };
    }
    // manage_team: never above the person's own role, checked again on Approve.
    const own = await this.access.rolesOn(chatbotId, userId);
    const role = a.role as ChatbotMemberRole | undefined;
    if (role && CHATBOT_ROLE_RANK[role] > rank(own)) {
      throw new HttpException(
        "You can't give someone more access than you have.",
        403,
      );
    }
    await this.access.assertCan(
      chatbotId,
      ChatbotCapability.MANAGE_PEOPLE,
      userId,
    );
    if (action.op === 'invite') {
      await this.invites!.create(chatbotId, {
        email: String(a.email),
        roles: [role!],
      });
      return { summary: `Invited ${String(a.email)}` };
    }
    if (action.op === 'change_role') {
      const team = await this.members!.list(chatbotId);
      await this.members!.set(
        chatbotId,
        team.map((m) => ({
          userId: m.userId,
          roles: m.userId === Number(a.userId) ? [role!] : m.roles,
        })),
      );
      return { summary: `Changed ${String(a.who)}’s role` };
    }
    await this.members!.remove(chatbotId, Number(a.userId));
    return { summary: `Removed ${String(a.who)} from the team` };
  }

  // ---- set_list ----------------------------------------------------------------------------------

  private async proposeList(
    input: Record<string, any>,
    chatbotId: string,
    userId: number,
  ): Promise<ActionProposal> {
    const access = await this.access
      .assert(chatbotId, ChatbotMemberRole.EDITOR, userId)
      .catch(noAccess);
    if (!access) return refused('no_access');
    const op = String(input.op ?? '') as ListOp;
    if (!LIST_OPS.includes(op)) {
      return wrong(
        'use_open_screen',
        `Use one of: ${LIST_OPS.join(', ')}. A list’s entries are changed on the list: ` +
          'open_screen with screen "list".',
      );
    }
    const wanted = str(input.list, 120);
    const all = await this.lists!.listLists(chatbotId);
    const found =
      all.find((l) => l.key === wanted) ??
      all.find((l) => same(l.name, wanted));
    if (!found) {
      return wrong(
        'unknown_list',
        all.length
          ? `No list "${wanted}". Lists: ${all.map((l) => l.name).join(', ')}.`
          : 'This good bot has no lists yet. New lists are made on the Lists screen.',
      );
    }
    const list = await this.owner!.decorate(access.chatbot, found);
    const name = list.name;
    const fieldOf = (value: unknown) => {
      const v = str(value, 120);
      return (
        list.fields.find((f) => !f.archived_at && f.key === v) ??
        list.fields.find((f) => !f.archived_at && same(f.label, v))
      );
    };
    const card = (
      label: string,
      before: unknown,
      after: unknown,
      args: Record<string, unknown>,
      kind: 'change' | 'confirm' = 'change',
    ): ActionProposal => ({
      ok: true,
      card: {
        field: ACTION_FIELD.set_list,
        label,
        before,
        after,
        kind,
        action: {
          tool: 'set_list',
          op,
          args: { list: list.key, summary: label, ...args },
        },
      },
    });

    switch (op) {
      case 'rename': {
        const next = str(input.name, 120);
        if (!next) return wrong('missing', 'Give the new name.');
        return card(`Rename the list "${name}"`, name, next, { name: next });
      }
      case 'add_field': {
        const f = input.field ?? {};
        const label = str(f.label, 120);
        const key = str(f.key, 60) || slug(label);
        const type = String(f.type ?? '') as ListFieldType;
        if (!label || !Object.values(ListFieldType).includes(type)) {
          return wrong('missing', 'Give the detail’s label and type.');
        }
        const field: ListFieldInput = {
          key,
          label,
          type,
          ...(f.required !== undefined
            ? { required: Boolean(f.required) }
            : {}),
          ...(f.options && typeof f.options === 'object'
            ? { options: f.options }
            : {}),
        };
        return card(`Add "${label}" to ${name}`, null, `${label} (${type})`, {
          field,
        });
      }
      case 'edit_field': {
        const field = fieldOf(input.fieldKey);
        if (!field) return wrong('unknown_field', fieldsLine(list));
        const c = input.fieldChanges ?? {};
        const changes: ListFieldPatch = {};
        if (c.label !== undefined) changes.label = str(c.label, 120);
        if (c.required !== undefined) changes.required = Boolean(c.required);
        if (c.options && typeof c.options === 'object')
          changes.options = c.options;
        if (!Object.keys(changes).length) {
          return wrong(
            'nothing_to_change',
            'Give what changes: label, required or options.',
          );
        }
        const show = (f: Record<string, unknown>) =>
          Object.keys(changes)
            .map(
              (k) =>
                `${k}: ${typeof f[k] === 'object' ? JSON.stringify(f[k]) : String(f[k])}`,
            )
            .join(', ');
        return card(
          `Change "${field.label}" in ${name}`,
          show(field as never),
          show(changes as never),
          { fieldKey: field.key, fieldChanges: changes },
        );
      }
      case 'remove_field': {
        const field = fieldOf(input.fieldKey);
        if (!field) return wrong('unknown_field', fieldsLine(list));
        return card(`Remove "${field.label}" from ${name}`, field.label, null, {
          fieldKey: field.key,
        });
      }
      case 'add_rule': {
        const kind = String(input.rule?.kind ?? '') as ListConstraintKind;
        if (!Object.values(ListConstraintKind).includes(kind)) {
          return wrong(
            'missing',
            `Give the rule’s kind: ${Object.values(ListConstraintKind).join(', ')}.`,
          );
        }
        const config = { ...(input.rule?.config ?? {}) } as Record<
          string,
          unknown
        >;
        // The model may name a field by its label: the service wants its key.
        for (const k of ['field', 'max_from']) {
          if (typeof config[k] === 'string')
            config[k] = fieldOf(config[k])?.key ?? config[k];
        }
        if (Array.isArray(config.fields)) {
          config.fields = config.fields.map((v) => fieldOf(v)?.key ?? v);
        }
        return card(
          `Add a rule to ${name}`,
          null,
          ruleText({ kind, config }, list),
          { kind, config },
        );
      }
      case 'remove_rule': {
        const byId = list.rules.find((r) => r.id === input.ruleId);
        const ofKind = list.rules.filter((r) => r.kind === input.rule?.kind);
        const rule = byId ?? (ofKind.length === 1 ? ofKind[0] : undefined);
        if (!rule) {
          return wrong(
            'unknown_rule',
            list.rules.length
              ? `Name the rule by ruleId: ${list.rules
                  .map((r) => `${r.id} (${ruleText(r, list)})`)
                  .join('; ')}.`
              : `${name} has no rules.`,
          );
        }
        // Taking a rule away makes the list less strict: the stronger confirm.
        return card(
          `Remove a rule from ${name}`,
          ruleText(rule, list),
          null,
          { ruleId: rule.id },
          'confirm',
        );
      }
      case 'set_abilities': {
        const given = (input.abilities ?? {}) as Record<string, unknown>;
        const change: Partial<ListAbilities> = {};
        for (const k of ['find', 'create', 'update'] as const) {
          if (given[k] === 'do_it' || given[k] === 'never')
            change[k] = given[k];
        }
        if (!Object.keys(change).length) {
          return wrong(
            'nothing_to_change',
            'Give find, create or update: do_it or never.',
          );
        }
        const next = { ...list.abilities, ...change };
        // Letting it add or change entries affects real people's bookings: confirm.
        const opens =
          (next.create === 'do_it' && list.abilities.create !== 'do_it') ||
          (next.update === 'do_it' && list.abilities.update !== 'do_it');
        return card(
          `What the good bot may do with ${name}`,
          abilitiesText(list.abilities),
          abilitiesText(next),
          { abilities: change },
          opens ? 'confirm' : 'change',
        );
      }
    }
  }

  // ---- set_test_questions --------------------------------------------------------------------------

  private async proposeCase(
    input: Record<string, any>,
    chatbotId: string,
    userId: number,
  ): Promise<ActionProposal> {
    const access = await this.access
      .assert(chatbotId, ChatbotMemberRole.EDITOR, userId)
      .catch(noAccess);
    if (!access) return refused('no_access');
    const op = String(input.op ?? '') as CaseOp;
    if (!CASE_OPS.includes(op)) {
      return wrong('unknown_op', `Use one of: ${CASE_OPS.join(', ')}.`);
    }
    const outcome = OUTCOMES.includes(input.outcome)
      ? (input.outcome as CheckupOutcomeChoice)
      : undefined;
    const facts = strings(input.facts);
    const mustNot = strings(input.mustNot);
    const card = (
      label: string,
      before: unknown,
      after: unknown,
      args: Record<string, unknown>,
    ): ActionProposal => ({
      ok: true,
      card: {
        field: ACTION_FIELD.set_test_questions,
        label,
        before,
        after,
        kind: 'change',
        action: { tool: 'set_test_questions', op, args },
      },
    });

    if (op === 'add') {
      const question = str(input.question, 500);
      if (!question) return wrong('missing', 'Give the question.');
      const item = { question, outcome: outcome ?? 'answer', facts };
      return card('Add a test question', null, caseText(item), {
        ...item,
        ...(mustNot ? { mustNot } : {}),
      });
    }

    const { cases } = await this.cases!.list(chatbotId);
    const wanted = str(input.question, 500);
    const item =
      cases.find((c) => c.id === input.caseId) ??
      (wanted ? cases.find((c) => same(c.question, wanted)) : undefined);
    if (!item) {
      return wrong(
        'unknown_question',
        'No saved test question like that. Give its caseId or its exact words.',
      );
    }
    if (item.safety) {
      return wrong(
        'safety_question',
        'Safety test questions stay as they are. Offer to add a new question instead.',
      );
    }
    const shown = (c: Pick<CaseView, 'question' | 'outcome' | 'facts'>) =>
      caseText(c);
    if (op === 'remove') {
      return card('Remove a test question', shown(item), null, {
        caseId: item.id,
        version: item.version,
      });
    }
    const changes: Record<string, unknown> = {};
    const newQuestion = str(input.newQuestion, 500);
    if (newQuestion) changes.question = newQuestion;
    if (outcome) changes.outcome = outcome;
    if (facts) changes.facts = facts;
    if (mustNot) changes.mustNot = mustNot;
    if (typeof input.active === 'boolean') changes.active = input.active;
    if (!Object.keys(changes).length) {
      return wrong(
        'nothing_to_change',
        'Give what changes: newQuestion, outcome, facts, mustNot or active.',
      );
    }
    const after = {
      question: (changes.question as string) ?? item.question,
      outcome: (changes.outcome as CheckupOutcomeChoice) ?? item.outcome,
      facts: (changes.facts as string[]) ?? item.facts,
    };
    const onOff =
      changes.active === undefined || changes.active === item.active
        ? ''
        : changes.active
          ? ' (on)'
          : ' (off)';
    return card(
      'Change a test question',
      shown(item),
      `${caseText(after)}${onOff}`,
      { caseId: item.id, version: item.version, changes },
    );
  }

  // ---- manage_team ---------------------------------------------------------------------------------

  private async proposeTeam(
    input: Record<string, any>,
    chatbotId: string,
    userId: number,
  ): Promise<ActionProposal> {
    const op = String(input.op ?? '') as TeamOp;
    if (!TEAM_OPS.includes(op)) {
      return wrong(
        'unknown_op',
        `Use one of: ${TEAM_OPS.join(', ')}. Leaving, handing over and withdrawing an ` +
          'invite are on the team screen.',
      );
    }
    const own = await this.access.rolesOn(chatbotId, userId);
    const role = isChatbotRole(input.role) ? input.role : undefined;
    // Never above the asker's own role (a Never), checked before whether they may manage people.
    if (role && CHATBOT_ROLE_RANK[role] > rank(own))
      return refused('above_own_role');
    if (!can(own, ChatbotCapability.MANAGE_PEOPLE)) return refused('no_access');
    const card = (
      label: string,
      before: unknown,
      after: unknown,
      args: Record<string, unknown>,
    ): ActionProposal => ({
      ok: true,
      // Team changes affect real people: always the stronger confirm.
      card: {
        field: ACTION_FIELD.manage_team,
        label,
        before,
        after,
        kind: 'confirm',
        action: { tool: 'manage_team', op, args },
      },
    });

    if (op === 'invite') {
      const email = str(input.email, 254).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return wrong('missing', 'Give their email address.');
      }
      if (!role)
        return wrong(
          'missing',
          'Give the role: viewer, editor, owner or responder.',
        );
      return card(
        `Invite ${email} as ${ROLE_WORDS[role]}`,
        null,
        `${email}: ${ROLE_WORDS[role]}`,
        { email, role },
      );
    }

    const team = await this.members!.list(chatbotId);
    const who = str(input.person, 254);
    const member =
      team.find((m) => same(m.email, who)) ??
      team.find((m) => same(m.name, who)) ??
      (Number(who) ? team.find((m) => m.userId === Number(who)) : undefined);
    if (!who || !member) {
      return wrong(
        'unknown_person',
        `No one called "${who}" on the team. The team: ${team
          .map((m) => m.name ?? m.email)
          .join(', ')}.`,
      );
    }
    if (member.userId === userId) {
      return wrong(
        'self',
        'Your own role and leaving the team are on the team screen.',
      );
    }
    // Changing or removing someone who holds more than the asker is the same Never.
    if (rank(member.roles) > rank(own)) return refused('above_own_role');
    const name = member.name ?? member.email ?? 'them';
    const roles = member.roles.map((r) => ROLE_WORDS[r]).join(', ');
    if (op === 'change_role') {
      if (!role) return wrong('missing', 'Give the new role.');
      if (member.roles.length === 1 && member.roles[0] === role) {
        return wrong('unchanged', `${name} is already ${ROLE_WORDS[role]}.`);
      }
      return card(`Change ${name}’s role`, roles, ROLE_WORDS[role], {
        userId: member.userId,
        who: name,
        role,
      });
    }
    return card(`Remove ${name} from the team`, `${name}: ${roles}`, null, {
      userId: member.userId,
      who: name,
    });
  }
}

const refused = (reason: RefusalReason): ActionProposal => ({
  ok: false,
  refuse: reason,
  note: 'The fixed line is shown to the person. Do not repeat it or offer a way around it.',
});

const wrong = (error: string, message: string): ActionProposal => ({
  ok: false,
  error,
  message,
});

/** A refused access check reads as "no access"; anything else is a real error. */
const noAccess = (error: unknown) => {
  if (error instanceof HttpException) return null;
  throw error;
};

const fieldsLine = (list: ListDefinitionView) =>
  `Details of ${list.name}: ${list.fields
    .filter((f) => !f.archived_at)
    .map((f) => `${f.label} (${f.key})`)
    .join(', ')}.`;

const slug = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'detail';

function httpMessage(error: HttpException): string {
  const body = error.getResponse();
  if (typeof body === 'string') return body;
  const message = (body as { message?: unknown })?.message;
  return Array.isArray(message)
    ? message.join(' ')
    : typeof message === 'string'
      ? message
      : error.message;
}
