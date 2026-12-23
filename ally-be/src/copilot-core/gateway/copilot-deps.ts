import type { Clash } from 'src/shelf/pending-parts';
import type { Lint, SentenceDef } from 'src/chatbot/sentences/sentence.types';
import type {
  StartCard,
  StartCardsChoice,
} from 'src/chatbot/bot-page/start-cards';
import type { AssistantChangeView } from 'src/assistant-copilot/type/change-event.type';
import type { InterviewState } from 'src/assistant-copilot/util/interview-state.util';
import { Injectable } from '@nestjs/common';
import type { AllowedActions } from 'src/chatbot/access/permission/action-catalogue';
import type { Readiness } from 'src/bot-draft/home/readiness/readiness';
import type { UsageFigure } from 'src/billing/usage/usage-query';
import type {
  MemoryFile,
  MemoryLineCheck,
  MemoryOwner,
  MemoryWriter,
} from '../memory/copilot-memory';
import type {
  ConfigSnapshot,
  ConfigWriteOptions,
  ConfigWriteResult,
} from 'src/assistant-copilot/service/config-registry.service';
import type {
  ListFieldInput,
  ListFieldPatch,
  ListInput,
  ListPatch,
  ListRuleInput,
} from 'src/chatbot/lists/list-definitions.service';
import type {
  ListAbilities,
  OwnerListView,
} from 'src/chatbot/lists/list-owner.service';

/** A passage as the gateway works on it: its real words, and whether it still answers. */
export interface CopilotPassage {
  id: string;
  text: string;
  live: boolean;
  sourceTitle: string;
  /** Held for a personal-data review: never read or changed by the Copilot. */
  held: boolean;
}

/** What every part write carries: one operation per card (one Undo), and the message it came from. */
export interface CopilotPartWriteOptions {
  operationId: string;
  copilotMessageId: string | null;
}

/**
 * What the core's gateway reads and writes through: the screens' own services live, or one eval
 * run's in-memory stores (`CopilotEvalStores`), which implement the same calls by the same rules.
 * Nothing here holds logic of its own.
 */
export interface CopilotCoreDeps {
  access: {
    assertMember(
      chatbotId: string,
      userId: number,
    ): Promise<{
      chatbot: { id: string; createdBy?: number | null };
      isAuthor: boolean;
    }>;
  };
  sessions: {
    ensure(
      chatbotId: string,
      userId: number,
    ): Promise<{ id: string; metadata?: Record<string, any> | null }>;
    keepConfirmation(id: string, card: { id: string }): Promise<unknown>;
    patchMetadata?(
      id: string,
      patch: Record<string, unknown>,
    ): Promise<unknown>;
    dropConfirmation(id: string, confirmationId: string): Promise<unknown>;
  };
  messages: {
    appendMessage(
      sessionId: string,
      row: Record<string, unknown>,
    ): Promise<{ id: string; seq: number }>;
    checkpointMessage(
      id: string,
      patch: Record<string, unknown>,
    ): Promise<unknown>;
  };
  registry: {
    snapshot(chatbotId: string, userId: number): Promise<ConfigSnapshot>;
    read(
      chatbotId: string,
      name: string,
    ): Promise<{
      field: { name: string; label: string };
      value: unknown;
      version: string;
    }>;
    write(
      chatbotId: string,
      name: string,
      value: unknown,
      options: ConfigWriteOptions,
    ): Promise<ConfigWriteResult>;
    assertMayWrite(
      chatbotId: string,
      name: string,
      userId: number,
    ): Promise<unknown>;
    /** A merged lever's value, as the part a write goes to (the confirm route's own step). */
    leverWrite?(
      field: string,
      value: unknown,
    ): { field: string; value: unknown };
  };
  /** The bot's History, and Undo by its event id (the History screen's own calls). */
  changes: {
    history(
      chatbotId: string,
      filter?: { limit?: number },
      viewerId?: number | null,
    ): Promise<AssistantChangeView[]>;
    undo(
      chatbotId: string,
      eventId: string,
      userId: number,
    ): Promise<ConfigWriteResult>;
    /** AF2: "Restore this version" (the History screen's own call), said to come from the Copilot. */
    restore?(
      chatbotId: string,
      eventId: string,
      userId: number,
      to: 'after' | 'before',
    ): Promise<ConfigWriteResult>;
  };
  /** What this person may do on this bot (the permission catalogue, §7b). */
  permission: {
    allowedActions(chatbotId: string, userId: number): Promise<AllowedActions>;
  };
  /** What is left before going live, as the go-live gate counts it (§7c). */
  readiness: { get(chatbotId: string): Promise<Readiness> };
  /** This bot's spend from the usage records; amounts for its creator only (§7d). */
  usage: {
    usage(req: {
      chatbotId: string;
      viewerUserId: number;
      creatorUserId: number | null;
    }): Promise<UsageFigure>;
  };
  /** The bot's knowledge, masked as the knowledge screens mask it (search and one passage). */
  knowledge?: {
    search(
      chatbotId: string,
      query: string,
      limit?: number,
    ): Promise<
      Array<{
        id: string;
        sourceTitle?: string | null;
        section?: string | null;
        text: string;
      }>
    >;
  } | null;
  /**
   * AF2: the knowledge book's own edits (the Knowledge screen's service), as the person, under one
   * operation id so one Undo takes the card back. `passage` is the real text, never sent to a model.
   */
  book?: {
    passage(chatbotId: string, chunkId: string): Promise<CopilotPassage | null>;
    edit(
      chatbotId: string,
      userId: number,
      chunkId: string,
      text: string,
      options: CopilotPartWriteOptions,
    ): Promise<{ chunkId: string }>;
    add(
      chatbotId: string,
      userId: number,
      text: string,
      options: CopilotPartWriteOptions,
    ): Promise<{ chunkIds: string[]; waiting: boolean }>;
    remove(
      chatbotId: string,
      userId: number,
      chunkId: string,
      options: CopilotPartWriteOptions,
    ): Promise<void>;
  } | null;
  /**
   * AF2 step 4: the Lists screen's own calls (list-definitions and list-owner), as the person.
   * Each checks the person's access again; the sandbox's lists keep the same rules.
   */
  lists?: CopilotListsDeps | null;
  /** AF2 step 4: Share → Chat page (its words, look, start cards and invite list). */
  page?: CopilotPageDeps | null;
  /** AF2 step 4: the Rules screen (if→then rules and reply checks), through its save checks. */
  rules?: CopilotRulesDeps | null;
  /** AF2 step 4: the shelf (add a ready-made part, take a waiting one back, save to Your parts). */
  shelf?: CopilotShelfDeps | null;
  /** AF2 step 4: the checklist's two owner ticks (shared the link, what it learned looks right). */
  checklist?: CopilotChecklistDeps | null;
  /** AF2 step 4: quick replies (the bot's own; Ally's stay on their screen). */
  quickReplies?: CopilotQuickRepliesDeps | null;
  /** AF2 step 4: a list's entries the owner, an import or a template made (never people's). */
  listRows?: CopilotListRowsDeps | null;
  /** The Copilot's memory files (§9): NOTES.md per bot, BUILDER.md, ORG.md. Absent: none kept. */
  memory?: {
    heads(input: {
      chatbotId: string;
      userId: number;
    }): Promise<Record<string, { version: number; head: string }>>;
    read(owner: MemoryOwner): Promise<MemoryFile>;
    append(
      owner: MemoryOwner,
      text: string,
      by: { kind: MemoryWriter; userId?: number | null; reason: string },
    ): Promise<MemoryLineCheck & { version?: number }>;
  } | null;
  /** The setup interview, when the bot has one running (the interview screen's own service). */
  interview: {
    snapshot(
      chatbotId: string,
      userId: number,
    ): Promise<{ state: InterviewState }>;
    recordQuestion(
      chatbotId: string,
      userId: number,
      topicId: string,
    ): Promise<
      | { ok: true; position: number; total: number; stage: string }
      | { ok: false; message: string }
    >;
    /** A confirmed change answers its topic (v1's `coverInterviewTopic`). */
    noteFieldChanged?(
      chatbotId: string,
      userId: number,
      field: string,
    ): Promise<void>;
  } | null;
}

export interface CopilotListsDeps {
  /** The bot's lists as the Lists screen shows them: fields, rules and the bot's switches. */
  all(chatbotId: string, userId: number): Promise<OwnerListView[]>;
  create(chatbotId: string, userId: number, input: ListInput): Promise<unknown>;
  /** Deletes a list (restorable for 30 days): only to take back a list the Copilot made. */
  remove(chatbotId: string, userId: number, key: string): Promise<unknown>;
  update(
    chatbotId: string,
    userId: number,
    key: string,
    patch: ListPatch,
  ): Promise<unknown>;
  addField(
    chatbotId: string,
    userId: number,
    key: string,
    field: ListFieldInput,
  ): Promise<unknown>;
  updateField(
    chatbotId: string,
    userId: number,
    key: string,
    fieldKey: string,
    patch: ListFieldPatch,
  ): Promise<unknown>;
  archiveField(
    chatbotId: string,
    userId: number,
    key: string,
    fieldKey: string,
  ): Promise<unknown>;
  addRule(
    chatbotId: string,
    userId: number,
    key: string,
    rule: ListRuleInput,
  ): Promise<unknown>;
  removeRule(
    chatbotId: string,
    userId: number,
    key: string,
    ruleId: string,
  ): Promise<unknown>;
  setAbilities(
    chatbotId: string,
    userId: number,
    key: string,
    change: Partial<ListAbilities>,
  ): Promise<unknown>;
}

/**
 * The eval runs whose sandbox the gateway may reach, by eval run id. A run token that names a
 * sandbox reaches only that run's stores, and only while the run is open here (in this process).
 */
@Injectable()
export class CopilotSandboxes {
  private readonly open = new Map<string, CopilotCoreDeps>();

  enter(evalRunId: string, deps: CopilotCoreDeps): void {
    this.open.set(evalRunId, deps);
  }

  leave(evalRunId: string): void {
    this.open.delete(evalRunId);
  }

  get(evalRunId: string): CopilotCoreDeps | undefined {
    return this.open.get(evalRunId);
  }
}

/** The live services behind the shared pieces (§7b–d), as the core's deps call them. */
export function liveSharedDeps(services: {
  permission: {
    allowedActions(
      userId: number,
      scope: { chatbotId: string },
    ): Promise<AllowedActions>;
  };
  readiness: CopilotCoreDeps['readiness'];
  usage: CopilotCoreDeps['usage'];
  memory?: CopilotCoreDeps['memory'];
}): Pick<CopilotCoreDeps, 'permission' | 'readiness' | 'usage' | 'memory'> {
  return {
    permission: {
      allowedActions: (chatbotId, userId) =>
        services.permission.allowedActions(userId, { chatbotId }),
    },
    readiness: services.readiness,
    usage: services.usage,
    memory: services.memory ?? null,
  };
}

/** AF2 step 4: Share → Chat page, as the screen shows it to this person. */
export interface CopilotPageView {
  title: string;
  assistantName: string;
  welcome: string;
  colour: string | null;
  bubble: string;
  theme: string;
  /** The owner's choice of start cards; null for the automatic ones. */
  startCards: StartCardsChoice | null;
  /** The automatic cards it can offer now. */
  startCardOptions: StartCard[];
  /** The invite list. */
  people: { id: string; kind: string; value: string }[];
}

/** The Share screen's own services, as the person (each checks their access first). */
export interface CopilotPageDeps {
  read(chatbotId: string, userId: number): Promise<CopilotPageView>;
  setWords(
    chatbotId: string,
    userId: number,
    patch: { title?: string; assistantName?: string; welcome?: string },
  ): Promise<void>;
  setLook(
    chatbotId: string,
    userId: number,
    patch: {
      accent?: string;
      bubbleColour?: string;
      theme?: string;
      startCards?: StartCardsChoice | null;
    },
  ): Promise<void>;
  addPeople(chatbotId: string, userId: number, emails: string[]): Promise<void>;
  removePerson(
    chatbotId: string,
    userId: number,
    entryId: string,
  ): Promise<void>;
}

/** AF2 step 4: one of the bot's rules, as the Rules screen lists it. */
export interface CopilotRuleView {
  key: string;
  def: SentenceDef;
  on: boolean;
  hard: boolean;
  text: string;
}

/** The Rules screen's own services, as the person (each checks their access first). */
export interface CopilotRulesDeps {
  list(chatbotId: string, userId: number): Promise<CopilotRuleView[]>;
  check(
    chatbotId: string,
    userId: number,
    input: { key?: string; def: SentenceDef },
  ): Promise<Lint[]>;
  save(
    chatbotId: string,
    userId: number,
    input: { key?: string; def: SentenceDef; on?: boolean },
  ): Promise<{ saved: { key: string } | null; lints: Lint[] }>;
  setOn(
    chatbotId: string,
    userId: number,
    key: string,
    on: boolean,
  ): Promise<void>;
  remove(chatbotId: string, userId: number, key: string): Promise<void>;
  checkInstruction(
    chatbotId: string,
    userId: number,
    text: string,
  ): Promise<{ refused: string | null; lints: Lint[] }>;
}

/** AF2 step 4: a part on the shelf, as the shelf lists it for this bot (never another's body). */
export interface CopilotShelfCard {
  id: string;
  title: string;
  kind: string;
  description: string;
  official: boolean;
  yours: boolean;
}

/** The shelf's own services, as the person (each checks their access first). */
export interface CopilotShelfDeps {
  cards(chatbotId: string, userId: number): Promise<CopilotShelfCard[]>;
  inUse(
    chatbotId: string,
    userId: number,
  ): Promise<{
    titles: string[];
    waiting: {
      index: number;
      title: string;
      partId: string | null;
      kind: string;
    }[];
  }>;
  preview(
    chatbotId: string,
    userId: number,
    partId: string,
  ): Promise<{
    clashes: Clash[];
    needsAnswers: boolean;
    waitsForPublish: boolean;
  }>;
  add(
    chatbotId: string,
    userId: number,
    partId: string,
  ): Promise<{ status: 'clashes' | 'problems' | 'waiting' | 'added' }>;
  removeWaiting(
    chatbotId: string,
    userId: number,
    index: number,
  ): Promise<void>;
  savable(
    chatbotId: string,
    userId: number,
  ): Promise<{
    lists: { key: string; name: string }[];
    session: string | null;
    rules: string[];
    exactAnswers: number;
  }>;
  save(
    chatbotId: string,
    userId: number,
    ref: { kind: string; key?: string },
    title: string,
  ): Promise<{ saved: boolean; problems: string[] }>;
}

/** The checklist's own service for the owner's two ticks, as the person. */
export interface CopilotChecklistDeps {
  marks(
    chatbotId: string,
    userId: number,
  ): Promise<{ shared: boolean; learnedChecked: boolean }>;
  mark(
    chatbotId: string,
    userId: number,
    mark: 'shared' | 'learned_checked',
  ): Promise<void>;
}

/** A quick reply as the home list shows it. */
export interface CopilotQuickReply {
  id: string;
  name: string;
  patterns: string[];
  responseText: string;
  active: boolean;
  required: boolean;
  /** `own` for the bot's own reply; Ally's defaults otherwise. */
  state: string;
  /** A required or safety reply: its wording is Ally's. */
  locked: boolean;
}

/** The home's quick replies list, as the person (its own access and lock rules). */
export interface CopilotQuickRepliesDeps {
  read(
    chatbotId: string,
    userId: number,
  ): Promise<{ items: CopilotQuickReply[]; version: string }>;
  change(
    chatbotId: string,
    userId: number,
    change: {
      op: 'add' | 'edit' | 'remove';
      id?: string;
      item?: Record<string, unknown>;
      version: string;
    },
  ): Promise<void>;
}

/** A list entry the owner, an import or a template made: details by label for the card. */
export interface CopilotListRow {
  id: string;
  version: number;
  title: string;
  /** Values by detail key, as the list stores them. */
  data: Record<string, unknown>;
  /** The same values for display, by detail label. */
  display: Record<string, string>;
  /** A template's example the owner hasn't changed yet. */
  example: boolean;
}

/**
 * A list's entries as the person, through the list's own service and rules. Only entries with no
 * person behind them: one made in chat, or tied to a contact, is never read or written here.
 */
export interface CopilotListRowsDeps {
  rows(
    chatbotId: string,
    userId: number,
    list: string,
  ): Promise<{ rows: CopilotListRow[] }>;
  /** Deleted entries among `ids` (to bring back). */
  removed(
    chatbotId: string,
    userId: number,
    list: string,
    ids: string[],
  ): Promise<CopilotListRow[]>;
  add(
    chatbotId: string,
    userId: number,
    list: string,
    data: Record<string, unknown>,
    dryRun: boolean,
  ): Promise<CopilotListRow>;
  edit(
    chatbotId: string,
    userId: number,
    list: string,
    id: string,
    data: Record<string, unknown>,
    version: number | undefined,
    dryRun: boolean,
  ): Promise<CopilotListRow>;
  remove(
    chatbotId: string,
    userId: number,
    list: string,
    id: string,
  ): Promise<void>;
  restore(
    chatbotId: string,
    userId: number,
    list: string,
    id: string,
  ): Promise<void>;
  /** Repeat weekly (the list screen's own): how many it adds, the first few. */
  repeat(
    chatbotId: string,
    userId: number,
    list: string,
    input: Record<string, unknown>,
    dryRun: boolean,
  ): Promise<{ count: number; first: string[] }>;
}
