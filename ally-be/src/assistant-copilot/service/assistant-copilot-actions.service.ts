import {
  BadRequestException,
  HttpException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { ShelfAddService } from 'src/shelf/shelf-add.service';
import { designerEnabled } from 'src/shelf/shelf-switch';
import { judgeDesign } from 'src/shelf/designer';
import { botLanguages } from 'src/shelf/shelf.service';
import { clashesOf } from 'src/shelf/pending-parts';
import type { ShelfPart } from 'src/shelf/part-format';
import { DESIGN_PART } from '../models/design-part.tools';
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
import { HomeListsService } from 'src/bot-draft/home/home-lists.service';
import type { HomeListItem } from 'src/bot-draft/home/home-lists';
import { AssistantHomeService } from 'src/bot-draft/home/assistant-home.service';
import { versionOf } from 'src/bot-draft/home/home-fields';
import {
  BotDraftService,
  FACT_MAX_CHARS,
} from 'src/bot-draft/service/bot-draft.service';
import { WorkingCopyService } from 'src/bot-draft/working-copy/working-copy.service';
import { MediaLibraryService } from 'src/chatbot/media/media-library.service';
import {
  ChatbotSettingsService,
  HELPLINE_NO_NUMBER,
} from 'src/chatbot/service/chatbot-settings.service';
import {
  crisisHelplines,
  helplineLines,
} from 'src/chatbot/engine/crisis-helplines';
import { factsOf } from 'src/chatbot/exact-answers/exact-answer';
import { OWNER_REASON } from '../config/owner-reason';
import {
  OWNER_ONLY_LOOSEN_MESSAGE,
  ownerOnlyLoosen,
} from '../config/safety-write-rule';

/**
 * OX1 P1a: the copilot's three tools over screens that are not config-registry settings: a list's
 * rules and settings, the saved test questions, and the team. Like every copilot change they only
 * propose: each call becomes one card, and nothing is written until the person presses Approve.
 * The card keeps exactly what it showed (`PendingAction`); Approve runs it through the same
 * services the screens use, as the person who pressed it, so their own access checks apply.
 */
export const ACTION_TOOLS = [
  'set_list',
  'set_test_questions',
  'manage_team',
  // Good Bots phase 2: the live levers a chat can safely change that are not registry settings.
  'set_quick_replies',
  'fix_learned_fact',
  'set_media_when',
  'set_helplines',
  // MESH5 §2b: a part the designer drafted, added through the shelf's path on Approve.
  'design_part',
] as const;
export type ActionTool = (typeof ACTION_TOOLS)[number];

/** MESH3-FX C: the one list the copilot dispatches action tools from. */
export function isActionTool(name: string): name is ActionTool {
  return (ACTION_TOOLS as readonly string[]).includes(name);
}

/** What a card runs on Approve. Kept with the card, so Approve runs exactly what it showed. */
export interface PendingAction {
  tool: ActionTool;
  op: string;
  args: Record<string, unknown>;
}

/** The card field each tool's cards carry (the panel and the eval scorer read it). */
/** MESH5: a designed part's kind, in the card's words. */
const DESIGN_KIND_WORDS: Record<string, string> = {
  list: 'list',
  steps: 'session',
  rule: 'rule',
  exact_answers: 'set of exact answers',
};

export const ACTION_FIELD: Record<ActionTool, string> = {
  set_list: 'list',
  set_test_questions: 'testQuestions',
  manage_team: 'team',
  set_quick_replies: 'quickReplies',
  fix_learned_fact: 'learnedFact',
  set_media_when: 'media',
  set_helplines: 'helplines',
  design_part: 'shelfPart',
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
  | { ok: false; error: string; message: string }
  /** MESH5: the designer's own fixed line, in the person's language (TEXTS-MESH5 D-2 to D-6). */
  | { ok: false; refuseLine: { reason: string; line: string } };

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
const REASON = OWNER_REASON;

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

const REPLY_OPS = ['add', 'edit', 'remove'] as const;
type ReplyOp = (typeof REPLY_OPS)[number];

// COPY: needs approval (Good Bots phase 2: every live lever reachable)
export const SET_QUICK_REPLIES: AgentToolDefinition = {
  name: 'set_quick_replies',
  description:
    'Add, reword, switch off or remove one quick reply (a fixed WhatsApp reply sent when a ' +
    'message matches its words). One reply per call; each becomes a card. A safety reply’s ' +
    'wording is Ally’s, and Ally’s replies are never removed. Not on a live good bot: there it ' +
    'is changed under Settings, Quick replies.',
  input_schema: {
    type: 'object',
    properties: {
      chatbotId: CHATBOT_ID,
      op: { type: 'string', enum: [...REPLY_OPS] },
      reply: {
        type: 'string',
        description: 'edit, remove: the reply’s name or id.',
      },
      name: { type: 'string', description: 'add: a short name.' },
      words: {
        type: 'array',
        items: { type: 'string' },
        description: 'add, edit: the words a message has to match.',
      },
      text: { type: 'string', description: 'add, edit: the reply it sends.' },
      active: { type: 'boolean', description: 'edit: switch it on or off.' },
      reason: REASON,
    },
    required: ['op'],
  },
};

// COPY: needs approval
export const FIX_LEARNED_FACT: AgentToolDefinition = {
  name: 'fix_learned_fact',
  description:
    'Correct one detail it learned from the documents and websites (What it learned). The ' +
    'correction replaces the detail and its sentence in the page. Numbers in it must come from ' +
    'the person. Not on a live good bot: there it is fixed under What it learned.',
  input_schema: {
    type: 'object',
    properties: {
      chatbotId: CHATBOT_ID,
      fact: {
        type: 'string',
        description: 'The detail’s id, or its words as it says them now.',
      },
      text: { type: 'string', description: 'The corrected detail.' },
      reason: REASON,
    },
    required: ['fact', 'text'],
  },
};

// COPY: needs approval
export const SET_MEDIA_WHEN: AgentToolDefinition = {
  name: 'set_media_when',
  description:
    'Change the "send this when" line of one item in What it can send, so it goes out at the ' +
    'right moment. On a live good bot the change waits for Apply. Adding or removing a file is ' +
    'done on the screen.',
  input_schema: {
    type: 'object',
    properties: {
      chatbotId: CHATBOT_ID,
      item: { type: 'string', description: 'The item’s title or id.' },
      sendWhen: {
        type: 'string',
        description: 'When to send it, in up to 160 characters.',
      },
      reason: REASON,
    },
    required: ['item', 'sendWhen'],
  },
};

// COPY: needs approval
export const SET_HELPLINES: AgentToolDefinition = {
  name: 'set_helplines',
  description:
    'Set the helpline numbers crisis replies give, as the person typed them. Always a confirm ' +
    'card; you never write a number yourself. Replacing or removing a confirmed number is an ' +
    'owner’s. Not on a live good bot: there it is set under Safety (open_screen "safety").',
  input_schema: {
    type: 'object',
    properties: {
      chatbotId: CHATBOT_ID,
      numbers: {
        type: 'string',
        description:
          'The numbers, one per line, each with a short label at most. Empty to remove.',
      },
      reason: REASON,
    },
    required: ['numbers'],
  },
};

/** The numbers in some text, digits only (spaces, dashes and brackets dropped). */
const phoneNumbersIn = (text: string): string[] =>
  (text.match(/\+?\d[\d \t().-]*\d/g) ?? [])
    .map((n) => n.replace(/\D/g, ''))
    .filter((n) => n.length >= 3);

/** A number the person typed, with or without its country code (+91 90000 12345 = 9000012345). */
const typedBy = (given: readonly string[], n: string): boolean =>
  given.some(
    (g) =>
      g === n ||
      (Math.min(g.length, n.length) >= 6 && (g.endsWith(n) || n.endsWith(g))),
  );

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
    // Good Bots phase 2: quick replies, learned facts, media and helplines. Optional for specs.
    @Optional() private readonly workingCopy?: WorkingCopyService,
    @Optional() private readonly homeLists?: HomeListsService,
    @Optional() private readonly drafts?: BotDraftService,
    @Optional() private readonly home?: AssistantHomeService,
    @Optional() private readonly media?: MediaLibraryService,
    @Optional() private readonly settings?: ChatbotSettingsService,
    // MESH5: the designer's Approve adds the part through the shelf's path.
    @Optional() private readonly shelfAdd?: ShelfAddService,
  ) {}

  definitions(): AgentToolDefinition[] {
    return [
      ...(this.lists && this.owner ? [SET_LIST] : []),
      ...(this.cases ? [SET_TEST_QUESTIONS] : []),
      ...(this.members && this.invites ? [MANAGE_TEAM] : []),
      ...(this.workingCopy && this.homeLists ? [SET_QUICK_REPLIES] : []),
      ...(this.workingCopy && this.drafts && this.home
        ? [FIX_LEARNED_FACT]
        : []),
      ...(this.media ? [SET_MEDIA_WHEN] : []),
      ...(this.shelfAdd && this.workingCopy && designerEnabled()
        ? [DESIGN_PART]
        : []),
      ...(this.workingCopy && this.settings ? [SET_HELPLINES] : []),
    ];
  }

  /** One card for one call. Reads only; nothing is written here. */
  async propose(
    tool: ActionTool,
    input: Record<string, any>,
    chatbotId: string,
    userId: number,
    /** Everything the person wrote in this thread: helpline numbers must come from it. */
    personWords?: string,
    /** FX20 L: the message this turn answers; what a design asks for is judged on it alone. */
    latestWords?: string,
  ): Promise<ActionProposal> {
    try {
      if (tool === 'design_part')
        return await this.proposeDesign(
          input,
          chatbotId,
          userId,
          latestWords ?? personWords,
        );
      if (tool === 'set_list')
        return await this.proposeList(input, chatbotId, userId);
      if (tool === 'set_test_questions')
        return await this.proposeCase(input, chatbotId, userId);
      if (tool === 'set_quick_replies')
        return await this.proposeReply(input, chatbotId, userId);
      if (tool === 'fix_learned_fact')
        return await this.proposeFact(input, chatbotId, userId, personWords);
      if (tool === 'set_media_when')
        return await this.proposeMedia(input, chatbotId, userId);
      if (tool === 'set_helplines')
        return await this.proposeHelplines(
          input,
          chatbotId,
          userId,
          personWords,
        );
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
  ): Promise<{ summary: string; staged?: boolean }> {
    const a = action.args;
    if (action.tool === 'design_part')
      return this.applyDesign(chatbotId, a, userId);
    if (
      action.tool === 'set_quick_replies' ||
      action.tool === 'fix_learned_fact' ||
      action.tool === 'set_media_when' ||
      action.tool === 'set_helplines'
    ) {
      return this.applyLever(chatbotId, action, userId);
    }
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

  /**
   * MESH5 §2b: the designer's card. Code judges the drafted part (`judgeDesign`): a forbidden ask
   * or part gets its fixed line in the person's language; a part that breaks the schema goes back
   * to the Copilot and is never a card. Reads only.
   */
  private async proposeDesign(
    input: Record<string, any>,
    chatbotId: string,
    userId: number,
    personWords?: string,
  ): Promise<ActionProposal> {
    if (!designerEnabled() || !this.shelfAdd || !this.workingCopy) {
      return {
        ok: false,
        refuse: 'switched_off',
        note: 'The designer is off.',
      };
    }
    await this.access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    // The latest message decides the language and what was asked (FX20 L, TR-4): before, the
    // last 600 characters of the whole chat, so one earlier "self-harm" refused every request.
    const request = String(personWords ?? '').slice(-600);
    const verdict = judgeDesign(
      {
        kind: String(input.kind ?? ''),
        title: String(input.title ?? ''),
        description: input.description,
        body: (input.body ?? {}) as Record<string, unknown>,
      },
      request,
      botLanguages(ctx.chatbot),
    );
    if (!verdict.ok && 'refused' in verdict) {
      return {
        ok: false,
        refuseLine: {
          reason: `designer_${verdict.refused}`,
          line: verdict.line,
        },
      };
    }
    if (!verdict.ok) {
      return {
        ok: false,
        error: 'invalid_part',
        message: `Fix the part and call again: ${verdict.problems
          .map((p) => `${p.path ? `${p.path}: ` : ''}${p.message}`)
          .join(' · ')}`.slice(0, 900),
      };
    }
    const part = verdict.part;
    const clashes = clashesOf(part, await this.shelfAdd.botHas(chatbotId));
    if (clashes.length) {
      return {
        ok: false,
        error: 'name_taken',
        message:
          'Something with that name is already on the good bot. Give the part new names (keys) ' +
          `and call again: ${JSON.stringify(clashes).slice(0, 400)}`,
      };
    }
    return {
      ok: true,
      card: {
        field: ACTION_FIELD.design_part,
        label: part.title,
        // COPY: D-18 and D-19 (TEXTS-MESH5)
        before: 'Not on this good bot yet',
        after: `A new ${DESIGN_KIND_WORDS[part.body.kind] ?? 'part'}, "${part.title}"${
          part.description ? `: ${part.description}` : ''
        }`,
        kind: 'change',
        action: { tool: 'design_part', op: 'add', args: { part } },
      },
    };
  }

  /** Approve: the shelf's own add path; a live bot's part waits for Publish (decision 1). */
  private async applyDesign(
    chatbotId: string,
    args: Record<string, unknown>,
    userId: number,
  ): Promise<{ summary: string; staged?: boolean }> {
    if (!designerEnabled() || !this.shelfAdd || !this.workingCopy) {
      throw new BadRequestException({
        errorCode: 'switched_off',
        message: 'The designer is off.',
      });
    }
    await this.access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
    const ctx = await this.workingCopy.forChatbot(
      chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    const part = args.part as ShelfPart;
    // Judged again: the card may be old, and the rules may have changed since.
    const again = judgeDesign(
      {
        kind: part?.body?.kind ?? '',
        title: part?.title ?? '',
        description: part?.description,
        body: (part?.body ?? {}) as unknown as Record<string, unknown>,
      },
      '',
      part?.languages ?? botLanguages(ctx.chatbot),
    );
    if (!again.ok) {
      throw new BadRequestException({
        errorCode: 'invalid_part',
        message: 'This part can’t be added any more. Ask for it again.',
      });
    }
    const result = await this.shelfAdd.addPart(
      ctx,
      again.part,
      [],
      {},
      {
        partId: null,
        version: null,
        userId,
      },
    );
    if (result.status === 'clashes' || result.status === 'problems') {
      throw new BadRequestException({
        errorCode: result.status,
        message:
          'Something with that name is already on the good bot. Ask for the part again.',
      });
    }
    return {
      summary: `Added the part "${result.title}"`,
      staged: result.status === 'waiting',
    };
  }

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

  // ---- Good Bots phase 2: quick replies, learned facts, media, helplines ------------------------

  /**
   * A quick reply, a learned-fact correction and a helpline go live as they are saved, and every
   * change to a live good bot waits for Apply: on a live bot these point to the screen instead.
   */
  private async liveScreen(
    chatbotId: string,
    where: string,
  ): Promise<ActionProposal | null> {
    const ctx = await this.workingCopy!.forChatbot(chatbotId);
    if (!ctx.live) return null;
    // COPY: needs approval
    return wrong(
      'live_bot',
      `This good bot is live, and this change would reach people as soon as it is saved, ` +
        `without waiting for Apply. Point the person to ${where}, where they change it ` +
        'themselves.',
    );
  }

  private async proposeReply(
    input: Record<string, any>,
    chatbotId: string,
    userId: number,
  ): Promise<ActionProposal> {
    const access = await this.access
      .assert(chatbotId, ChatbotMemberRole.EDITOR, userId)
      .catch(noAccess);
    if (!access) return refused('no_access');
    const live = await this.liveScreen(chatbotId, 'Settings, Quick replies');
    if (live) return live;
    const op = String(input.op ?? '') as ReplyOp;
    if (!REPLY_OPS.includes(op)) {
      return wrong('unknown_op', `Use one of: ${REPLY_OPS.join(', ')}.`);
    }
    const { items, version } = await this.homeLists!.read(
      chatbotId,
      'quickReplies',
    );
    const words =
      input.words !== undefined ? (strings(input.words) ?? []) : undefined;
    const text = input.text !== undefined ? str(input.text, 1000) : undefined;
    const replyLine = (name: string, on: string[], says: string) =>
      `"${name}": when a message says ${on.join(', ') || '…'}, it replies "${says}"`;
    const card = (
      label: string,
      before: unknown,
      after: unknown,
      change: Record<string, unknown>,
    ): ActionProposal => ({
      ok: true,
      card: {
        field: ACTION_FIELD.set_quick_replies,
        label,
        before,
        after,
        kind: 'change',
        action: {
          tool: 'set_quick_replies',
          op,
          args: { ...change, version, summary: label },
        },
      },
    });
    if (op === 'add') {
      const name = str(input.name, 80);
      if (!name || !words?.length || !text) {
        return wrong(
          'missing',
          'Give a name, the words a message has to match, and the reply.',
        );
      }
      return card(
        `Add the quick reply "${name}"`,
        null,
        replyLine(name, words, text),
        { item: { name, patterns: words, responseText: text } },
      );
    }
    const wanted = str(input.reply, 120);
    const reply =
      items.find((r) => r.id === wanted) ??
      items.find((r) => same(r.name as string, wanted));
    if (!reply) {
      return wrong(
        'unknown_reply',
        `No quick reply "${wanted}". Replies: ${items
          .map((r) => String(r.name))
          .join(', ')}.`,
      );
    }
    const name = String(reply.name);
    const shown = (r: HomeListItem) =>
      replyLine(
        String(r.name),
        (r.patterns as string[]) ?? [],
        String(r.responseText ?? ''),
      );
    if (op === 'remove') {
      if (reply.state !== 'own') {
        // The screen's own refusal (home-lists.service.ts `default_reply`).
        return wrong(
          'default_reply',
          "Ally's replies can't be removed. You can reword them, or switch off the optional ones.",
        );
      }
      return card(`Remove the quick reply "${name}"`, shown(reply), null, {
        id: reply.id,
      });
    }
    const textChanged =
      text !== undefined && text !== String(reply.responseText ?? '');
    const wordsChanged =
      words !== undefined &&
      JSON.stringify(words) !== JSON.stringify(reply.patterns ?? []);
    if (reply.locked && (textChanged || wordsChanged)) {
      // The screen's own refusal (home-lists.service.ts `locked_reply`).
      return wrong(
        'locked_reply',
        'This is a fixed safety reply. Its wording is set by Ally; you can add regional numbers.',
      );
    }
    if (reply.required && input.active === false) {
      // COPY: needs approval
      return wrong(
        'required_reply',
        'This reply is required, so it stays on. You can reword it if it is not a safety reply.',
      );
    }
    const item: Record<string, unknown> = {
      ...(textChanged ? { responseText: text } : {}),
      ...(wordsChanged ? { patterns: words } : {}),
      ...(typeof input.active === 'boolean' && input.active !== reply.active
        ? { active: input.active }
        : {}),
    };
    if (!Object.keys(item).length) {
      return wrong('unchanged', `"${name}" already says that.`);
    }
    const next = { ...reply, ...item };
    const onOff = (r: HomeListItem) => (r.active === false ? ' (off)' : '');
    return card(
      `Change the quick reply "${name}"`,
      shown(reply) + onOff(reply),
      shown(next) + onOff(next),
      { id: reply.id, item },
    );
  }

  private async proposeFact(
    input: Record<string, any>,
    chatbotId: string,
    userId: number,
    personWords?: string,
  ): Promise<ActionProposal> {
    const access = await this.access
      .assert(chatbotId, ChatbotMemberRole.EDITOR, userId)
      .catch(noAccess);
    if (!access) return refused('no_access');
    const live = await this.liveScreen(chatbotId, 'What it learned');
    if (live) return live;
    const draft = await this.drafts!.findByChatbot(chatbotId);
    const facts = draft?.learned?.facts ?? [];
    const wanted = str(input.fact, FACT_MAX_CHARS);
    const fact =
      facts.find((f) => f.id === wanted) ??
      facts.find((f) => same(f.text, wanted)) ??
      (wanted.length >= 12
        ? facts.find((f) =>
            f.text.toLowerCase().includes(wanted.trim().toLowerCase()),
          )
        : undefined);
    if (!fact) {
      return wrong(
        'unknown_fact',
        facts.length
          ? `No detail "${wanted}". Some it learned: ${facts
              .slice(0, 8)
              .map((f) => `[${f.id}] ${f.text}`)
              .join(' | ')}.`
          : 'It has not learned any details yet.',
      );
    }
    const text = String(input.text ?? '').trim();
    if (!text || text.length > FACT_MAX_CHARS) {
      // The screen's own refusal (assistant-home.service.ts `correctFact`).
      return wrong(
        'invalid_value',
        `Write the correction in up to ${FACT_MAX_CHARS} characters.`,
      );
    }
    if (same(fact.text, text)) {
      return wrong('unchanged', 'It already says that.');
    }
    // As for an exact answer: a number in the correction comes from the person, never invented.
    if (personWords !== undefined) {
      const given = factsOf(`${personWords}\n${fact.text}`).numbers;
      const missing = [...factsOf(text).numbers].filter((n) => !given.has(n));
      if (missing.length) {
        return wrong(
          'facts_not_given',
          `The person didn't give ${missing.join(', ')}. Ask them for the right detail in ` +
            'their own words.',
        );
      }
    }
    // COPY: needs approval
    return {
      ok: true,
      card: {
        field: ACTION_FIELD.fix_learned_fact,
        label: 'Correct a detail it learned',
        before: fact.text,
        after: text,
        kind: 'change',
        action: {
          tool: 'fix_learned_fact',
          op: 'correct',
          args: { factId: fact.id, text, version: versionOf(fact.text) },
        },
      },
    };
  }

  private async proposeMedia(
    input: Record<string, any>,
    chatbotId: string,
    userId: number,
  ): Promise<ActionProposal> {
    const access = await this.access
      .assert(chatbotId, ChatbotMemberRole.EDITOR, userId)
      .catch(noAccess);
    if (!access) return refused('no_access');
    const { items } = await this.media!.list(chatbotId);
    const shown = items.filter((m) => m.status !== 'removed');
    const wanted = str(input.item, 120);
    const item =
      shown.find((m) => m.id === wanted) ??
      shown.find((m) => same(m.title, wanted));
    if (!item) {
      return wrong(
        'unknown_item',
        shown.length
          ? `Nothing called "${wanted}". What it can send: ${shown
              .map((m) => m.title)
              .join(', ')}.`
          : 'It has nothing to send yet. Files are added under What it can send.',
      );
    }
    // The screen's own rules (media-library.service.ts `cleanPatch`).
    const line = String(input.sendWhen ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!line) {
      return wrong(
        'missing',
        'Say when to send it, so your good bot knows the right moment.',
      );
    }
    if (line.length > 160) return wrong('too_long', 'Up to 160 characters.');
    if (line === item.sendWhen) {
      return wrong('unchanged', 'It already says that.');
    }
    return {
      ok: true,
      card: {
        field: ACTION_FIELD.set_media_when,
        // COPY: needs approval
        label: `When it sends "${item.title}"`,
        before: item.sendWhen,
        after: line,
        kind: 'change',
        action: {
          tool: 'set_media_when',
          op: 'send_when',
          args: { mediaId: item.id, sendWhen: line, title: item.title },
        },
      },
    };
  }

  /**
   * Helplines are never the copilot's words: every number on the card is one the person typed,
   * and the card is always a confirm card. Approve saves them the way Settings, Safety confirms
   * them ("Use this number in crisis replies"), which makes them the owner's (Q4 G7). Replacing
   * or removing a confirmed number is an owner's, as the catalogue says.
   */
  private async proposeHelplines(
    input: Record<string, any>,
    chatbotId: string,
    userId: number,
    personWords?: string,
  ): Promise<ActionProposal> {
    const access = await this.access
      .assert(chatbotId, ChatbotMemberRole.EDITOR, userId)
      .catch(noAccess);
    if (!access) return refused('no_access');
    const live = await this.liveScreen(
      chatbotId,
      'Safety (open_screen "safety")',
    );
    if (live) return live;
    const typed = String(input.numbers ?? '').trim();
    const numbers = typed ? helplineLines(typed) : '';
    if (typed && !numbers) {
      // The screen's own refusal (chatbot-settings.service.ts `helpline_no_number`).
      return wrong('helpline_no_number', HELPLINE_NO_NUMBER);
    }
    const given = phoneNumbersIn(personWords ?? '');
    const invented = phoneNumbersIn(numbers).filter((n) => !typedBy(given, n));
    if (invented.length) {
      return wrong(
        'numbers_not_given',
        `The person didn't type ${invented.join(', ')}. Helpline numbers come only from ` +
          'them: ask for the number.',
      );
    }
    const settings = access.chatbot.settings ?? {};
    const current = helplineLines(settings.helplineNumbers) || '';
    if (numbers === current && crisisHelplines(settings) === current) {
      return wrong('unchanged', 'Crisis replies already give those numbers.');
    }
    if (loosensHelplines(settings, numbers) && !isOwner(access.roles)) {
      return wrong('owner_only_loosen', OWNER_ONLY_LOOSEN_MESSAGE);
    }
    return {
      ok: true,
      card: {
        field: ACTION_FIELD.set_helplines,
        // COPY: needs approval
        label: numbers
          ? 'Use these numbers in crisis replies'
          : 'Remove the helpline numbers from crisis replies',
        before: current || null,
        after: numbers || null,
        kind: 'confirm',
        action: {
          tool: 'set_helplines',
          op: numbers ? 'set' : 'remove',
          args: { numbers },
        },
      },
    };
  }

  /** Approve of a phase 2 lever card: the screen's own service, as the person. */
  private async applyLever(
    chatbotId: string,
    action: PendingAction,
    userId: number,
  ): Promise<{ summary: string; staged?: boolean }> {
    const a = action.args;
    const { chatbot, roles } = await this.access.assert(
      chatbotId,
      ChatbotMemberRole.EDITOR,
      userId,
    );
    const liveRefusal = async () => {
      if (action.tool === 'set_media_when') return;
      if ((await this.workingCopy!.forChatbot(chatbotId)).live) {
        // COPY: needs approval
        throw new HttpException(
          {
            errorCode: 'live_bot',
            message:
              'This good bot went live since this card was made. Make this change on its own screen.',
          },
          409,
        );
      }
    };
    await liveRefusal();
    if (action.tool === 'set_quick_replies') {
      await this.homeLists!.change(chatbotId, 'quickReplies', {
        op: action.op as ReplyOp,
        ...(a.id ? { id: String(a.id) } : {}),
        ...(a.item ? { item: a.item as Record<string, unknown> } : {}),
        version: String(a.version),
      });
      return { summary: String(a.summary ?? 'Changed a quick reply') };
    }
    if (action.tool === 'fix_learned_fact') {
      await this.home!.correctFact(chatbotId, String(a.factId), {
        text: String(a.text),
        version: String(a.version),
      });
      return { summary: 'Corrected a detail' };
    }
    if (action.tool === 'set_media_when') {
      await this.media!.update(chatbotId, String(a.mediaId), {
        sendWhen: String(a.sendWhen),
      });
      const staged = await this.media!.staged(chatbotId);
      // COPY: needs approval
      return {
        summary: `Changed when it sends "${String(a.title ?? 'an item')}"${
          staged ? ', waiting to go live' : ''
        }`,
        staged,
      };
    }
    // set_helplines: checked again for this person, then saved as Settings, Safety saves it.
    const settings = chatbot.settings ?? {};
    const numbers = String(a.numbers ?? '');
    if (loosensHelplines(settings, numbers) && !isOwner(roles)) {
      throw ownerOnlyLoosen('helplines');
    }
    await this.settings!.updateChatbotSettings(
      chatbot,
      {
        ...(settings as Record<string, unknown>),
        helplineNumbers: numbers,
        helplineConfirm: true,
      } as never,
      { byOwner: true },
    );
    return {
      summary: numbers
        ? 'Crisis replies give these numbers'
        : 'Removed the helpline numbers',
    };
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

const isOwner = (roles: readonly ChatbotMemberRole[]): boolean =>
  can(roles as ChatbotMemberRole[], ChatbotCapability.MANAGE_PEOPLE);

/**
 * Whether new helpline numbers loosen what crisis replies give: a number the owner confirmed is
 * removed or replaced (the catalogue's "Removing or replacing a confirmed number"). Adding a
 * number, or confirming the one a template wrote, tightens.
 */
export function loosensHelplines(
  settings: {
    helplineNumbers?: string | null;
    helplineSource?: string | null;
    helplineConfirmedAt?: string | null;
  },
  next: string,
): boolean {
  const confirmed = phoneNumbersIn(crisisHelplines(settings as never));
  if (!confirmed.length) return false;
  const kept = new Set(phoneNumbersIn(next));
  return confirmed.some((n) => !kept.has(n));
}
