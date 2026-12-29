import type { Clash } from 'src/shelf/pending-parts';
import type { Lint, SentenceDef } from 'src/chatbot/sentences/sentence.types';
import type {
  StartCard,
  StartCardsChoice,
} from 'src/chatbot/bot-page/start-cards';
import type { AssistantChangeView } from 'src/assistant-copilot/type/change-event.type';
import type { InterviewState } from 'src/assistant-copilot/util/interview-state.util';
import { Injectable } from '@nestjs/common';
import type { Dataset } from '../analyze/analyze.types';
import type { AnalyzeRun } from '../analyze/analyze.service';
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
    /** AF3-M: an analysis's receipt, kept with the bot's thread for the action log. */
    keepAnalysisReceipt?(
      id: string,
      receipt: Record<string, unknown>,
    ): Promise<unknown>;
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
    /** S-199: the answered card on its message, so a reload doesn't show it open. */
    settleCard?(
      messageId: string,
      confirmationId: string,
      answer: 'confirmed' | 'declined' | 'not_made',
      userId: number,
    ): Promise<unknown>;
  };
  registry: {
    /** Whether the bot has gone live (its changes then wait for Publish). */
    isLive?(chatbotId: string): Promise<boolean>;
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
    /** The sources the words name by title: how far each is read, and its first passages. */
    named?(
      chatbotId: string,
      query: string,
      limit?: number,
    ): Promise<
      Array<{
        title: string;
        state: 'ready' | 'being_read' | 'failed' | 'waiting_for_review';
        passages: Array<{
          id: string;
          sourceTitle?: string | null;
          section?: string | null;
          text: string;
        }>;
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
  /** AF2 step 4: Try it, as the person (nothing sent or saved). */
  tests?: CopilotTestDeps | null;
  /** AF2 step 4: the Checkup's questions and runs, as the person. */
  checkup?: CopilotCheckupDeps | null;
  quickReplies?: CopilotQuickRepliesDeps | null;
  /** AF2 step 4: new draft bots and templates (create_bot, use_template). */
  bots?: CopilotBotsDeps | null;
  /** AF2 step 4: the Media screen's files and the chat page's images (set_media). */
  media?: CopilotMediaDeps | null;
  /** AF2 step 4: a list's entries the owner, an import or a template made (never people's). */
  /** AF2 step 4: what the bot reads (Knowledge → Sources), as the person. */
  sources?: CopilotSourcesDeps | null;
  /** AF2 step 4: the Safety screen, only ever stricter (approved 23 Dec). */
  safety?: CopilotSafetyDeps | null;
  /** AF2 step 4: reorganise the knowledge (regroup_book). */
  regroup?: CopilotBookDeps | null;
  /** AF2 step 4: the template's setup answers (set_answer). */
  setupAnswers?: CopilotSetupAnswersDeps | null;
  /** AF2 step 4: questions it couldn't answer (settle_gap). */
  gaps?: CopilotGapsDeps | null;
  /** AF2 Part D: skills an eval run tries beside the shipped ones (never set on a live run). */
  skillTries?: string[] | null;
  listRows?: CopilotListRowsDeps | null;
  /** AF3-X: `analyze`, the sandbox over masked datasets of bots already checked. Absent: off. */
  analyze?: CopilotAnalyzeDeps | null;
  /** AF3-M: the bots one question may cover (one organisation), and their numbers. */
  across?: import('../across/my-bots-tool').CopilotAcrossDeps | null;
  /** AF3-R: reports, watches and "Needs you"; absent in a sandbox run. */
  reports?: import('../reports/report-tools').CopilotReportsDeps | null;
  /** AF3-L: the behaviour diff, publishing a live bot's waiting changes, releases and roll back. */
  releases?:
    | import('../releases/copilot-releases.service').CopilotReleasesDeps
    | null;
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
  /** Build lane: a template's setup questions, for the setup step's own words and choices. */
  templates?: {
    setupQuestionOf(
      chatbotId: string,
      key: string,
    ): Promise<{
      ask: string;
      yes: string | null;
      kind?: string;
      choices?: string[];
      hint?: string | null;
      suggestions?: string[];
      why?: string | null;
      check?: 'phone' | 'hours' | 'email' | 'link' | null;
      skip?: boolean;
    } | null>;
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

/** One source the bot reads, as Knowledge → Sources lists it. */
export interface CopilotSource {
  id: string;
  title: string;
  /**
   * `text` pasted, `page` a web page added by address, `website_page` a page read from the
   * bot's website (taken away with an Undo), `file` an upload, `shared` a library document
   * (its owner keeps it), `typed` the passages typed by hand.
   */
  kind: 'text' | 'page' | 'website_page' | 'file' | 'shared' | 'typed';
  url: string | null;
  status: string;
  lastReadAt: string | null;
  archived: boolean;
  /** A website page taken away, with the removal to undo. */
  removed: boolean;
  eventId: string | null;
  canReread: boolean;
  canRemove: boolean;
}

/** Knowledge → Sources, through the screens' own services and gates. */
export interface CopilotSourcesDeps {
  /** Every source, a removed website page included (with its event). */
  list(chatbotId: string, userId: number): Promise<CopilotSource[]>;
  /** Ally's library the bot may copy from. */
  pool(
    chatbotId: string,
    userId: number,
  ): Promise<{ id: string; title: string }[]>;
  /** The new source's id. */
  addText(
    chatbotId: string,
    userId: number,
    doc: { title: string; text: string },
  ): Promise<string>;
  addPage(
    chatbotId: string,
    userId: number,
    page: { title: string; url: string },
  ): Promise<string>;
  /** The copies' ids. */
  addFromPool(
    chatbotId: string,
    userId: number,
    documentId: string,
  ): Promise<string[]>;
  rename(
    chatbotId: string,
    userId: number,
    id: string,
    title: string,
  ): Promise<void>;
  /** A website page's removal has an event to undo; a document's has none. */
  remove(
    chatbotId: string,
    userId: number,
    id: string,
  ): Promise<{ eventId: string | null }>;
  restore(chatbotId: string, userId: number, eventId: string): Promise<void>;
  reread(chatbotId: string, userId: number, id: string): Promise<void>;
  /** The bot's website couldn't be read (its checklist names it). */
  crawlFailed(chatbotId: string, userId: number): Promise<boolean>;
  forgetFailed(chatbotId: string, userId: number): Promise<boolean>;
}

/** The Reorganise panel, as the person: where it stands, its estimate, and its five buttons. */
export interface CopilotBookDeps {
  status(
    chatbotId: string,
    userId: number,
  ): Promise<{ state: string | null; canUndo: boolean }>;
  estimate(
    chatbotId: string,
    userId: number,
  ): Promise<{
    available: boolean;
    reason: string | null;
    canSpend: boolean;
    /** Sources still being read: it waits for them. */
    busy: string[];
    costUsd: number;
    minutes: number;
    sources: number;
  }>;
  act(
    chatbotId: string,
    userId: number,
    op: 'start' | 'retry' | 'apply' | 'discard' | 'undo',
  ): Promise<void>;
}

/** One of the template's setup questions with the owner's answer as typed. */
export interface CopilotSetupAnswer {
  key: string;
  ask: string;
  kind: string;
  answer: string | boolean | string[] | null;
  /** It fills the helpline, the safety pack or the care team: never changed by the Copilot. */
  safety: boolean;
}

export interface CopilotSetupAnswersDeps {
  answers(chatbotId: string, userId: number): Promise<CopilotSetupAnswer[]>;
  /** A written answer, applied as setup would have applied it. */
  answer(
    chatbotId: string,
    userId: number,
    key: string,
    text: string,
  ): Promise<{ staged: boolean }>;
}

/** A question it couldn't answer, as the screen shows it (personal details hidden). */
export interface CopilotGap {
  id: string;
  kind: 'real' | 'predicted';
  question: string;
  count: number;
}

export interface CopilotGapsDeps {
  list(chatbotId: string, userId: number): Promise<CopilotGap[]>;
  /** Whether a real message with these words gets Ally's fixed crisis reply. */
  crisis(chatbotId: string, userId: number, question: string): Promise<boolean>;
  answer(
    chatbotId: string,
    userId: number,
    gapId: string,
    text: string,
  ): Promise<void>;
  decline(chatbotId: string, userId: number, gapId: string): Promise<void>;
  dismiss(
    chatbotId: string,
    userId: number,
    gapId: string,
    undo: boolean,
  ): Promise<void>;
}

/** A Try it reply, as the Copilot reads it (AF2 step 4). */
export interface CopilotTestReply {
  reply: string;
  handledBy: string;
  language: string | null;
  /** The crisis reply went out (the fixed text with helplines). */
  crisis: boolean;
  /** Who a real chat would have alerted; a test alerts nobody. */
  wouldAlert: string | null;
  citations: number;
  declined: boolean;
}

/** Try it and the retrieval tester: nothing is sent to anyone or saved on the bot. */
export interface CopilotTestDeps {
  chat(
    chatbotId: string,
    userId: number,
    message: string,
    history?: { role: 'user' | 'assistant'; content: string }[],
  ): Promise<CopilotTestReply>;
  book(
    chatbotId: string,
    userId: number,
    question: string,
  ): Promise<{
    decision: string;
    reason: string;
    passages: { title: string; score: number | null; cited: boolean }[];
  }>;
}

/** A Checkup question as its screen lists it. */
export interface CopilotCheckupCase {
  id: string;
  question: string;
  /** What the bot should do: answer, dont_know, decline or person. */
  outcome: string | null;
  facts: string[];
  mustNot: string[];
  language: string | null;
  active: boolean;
  /** One of Ally's safety questions: never changed by the Copilot. */
  safety: boolean;
  version: string;
  /** Its last result (passed, partly, failed…), or null. */
  last: string | null;
}

export interface CopilotCheckupResult {
  question: string;
  verdict: string;
  reasons: string[];
  reply: string;
  safety: boolean;
}

/** The Checkup through its own services: their limits, credit checks and safety locks. */
export interface CopilotCheckupDeps {
  cases(chatbotId: string, userId: number): Promise<CopilotCheckupCase[]>;
  create(
    chatbotId: string,
    userId: number,
    input: { question: string; outcome: string; facts?: string[] },
  ): Promise<CopilotCheckupCase>;
  edit(
    chatbotId: string,
    userId: number,
    caseId: string,
    change: Record<string, unknown> & { version: string },
  ): Promise<void>;
  remove(
    chatbotId: string,
    userId: number,
    caseId: string,
    version: string,
  ): Promise<void>;
  restore(chatbotId: string, userId: number, caseId: string): Promise<void>;
  /** Answer a question it couldn't: into the owner's notes. */
  answer(
    chatbotId: string,
    userId: number,
    caseId: string,
    text: string,
  ): Promise<void>;
  notOffered(chatbotId: string, userId: number, caseId: string): Promise<void>;
  keep(
    chatbotId: string,
    userId: number,
    questions: { question: string; facts: string[] }[],
  ): Promise<void>;
  suggest(
    chatbotId: string,
    userId: number,
  ): Promise<{ question: string; facts: string[] }[]>;
  tryOne(
    chatbotId: string,
    userId: number,
    caseId: string,
  ): Promise<CopilotCheckupResult | null>;
  start(
    chatbotId: string,
    userId: number,
    only: 'all' | 'failed',
  ): Promise<{ id: string }>;
  run(
    chatbotId: string,
    userId: number,
    runId: string,
  ): Promise<{
    id: string;
    status: string;
    total: number;
    done: number;
    results: CopilotCheckupResult[];
  }>;
}

/** A use-case template as the Copilot shows it: its lists (and which the bot has), its questions. */
export interface CopilotTemplateCard {
  id: string;
  name: string;
  one_liner?: string;
  lists: { name: string; has: boolean }[];
  setup: { key: string; ask: string }[];
}

/**
 * New draft bots and templates, as the person, through "Create new bot" and Tools' own services. A
 * new bot is always a draft nobody can reach; a template's safety pack only ever gets stricter.
 */
export interface CopilotBotsDeps {
  /** The names of the bots the person owns. */
  mine(userId: number): Promise<string[]>;
  create(
    userId: number,
    input: {
      name: string;
      description: string;
      template?: string;
      answers?: Record<string, unknown>;
    },
  ): Promise<{ chatbotId: string | null; name: string }>;
  catalogue(chatbotId: string, userId: number): Promise<CopilotTemplateCard[]>;
  /** The names of the templates this bot was set up from or had added. */
  installed(chatbotId: string, userId: number): Promise<string[]>;
  install(
    chatbotId: string,
    userId: number,
    templateId: string,
    answers: Record<string, unknown>,
  ): Promise<{ added: string[]; skipped: string[] }>;
  upgradeView(
    chatbotId: string,
    userId: number,
  ): Promise<
    | { available: false }
    | {
        available: true;
        name: string;
        from: number;
        to: number;
        changes: { part: string; label: string; edited: boolean }[];
      }
  >;
  upgrade(
    chatbotId: string,
    userId: number,
    choices: Record<string, 'keep' | 'new'>,
  ): Promise<void>;
}

/** A Media screen file as the Copilot sees it (never its links). */
export interface CopilotMediaFile {
  id: string;
  kind: string;
  title: string;
  sendWhen: string;
  caption: string | null;
  altText: string | null;
  languages: string[];
  active: boolean;
  /** live | new | changed | removed (waiting for Publish). */
  status: string;
}

/** A chat page image (never its links). */
export interface CopilotMediaImage {
  id: string;
  kind: string;
  alt: string;
  fileName: string;
}

/** The Media screen and the chat page's images, as the person, through their own services. */
export interface CopilotMediaDeps {
  files(chatbotId: string, userId: number): Promise<CopilotMediaFile[]>;
  documents(
    chatbotId: string,
    userId: number,
  ): Promise<
    { id: string; title: string; isPdf: boolean; alreadyAdded: boolean }[]
  >;
  edit(
    chatbotId: string,
    userId: number,
    id: string,
    patch: Record<string, unknown>,
  ): Promise<void>;
  remove(chatbotId: string, userId: number, id: string): Promise<void>;
  restore(chatbotId: string, userId: number, id: string): Promise<void>;
  fromDocument(
    chatbotId: string,
    userId: number,
    documentId: string,
  ): Promise<{ id: string }>;
  images(chatbotId: string, userId: number): Promise<CopilotMediaImage[]>;
  /** A removed image that can still come back, or null. */
  image(
    chatbotId: string,
    userId: number,
    id: string,
  ): Promise<CopilotMediaImage | null>;
  setAlt(
    chatbotId: string,
    userId: number,
    id: string,
    alt: string,
  ): Promise<void>;
  detachImage(chatbotId: string, userId: number, id: string): Promise<void>;
  restoreImage(chatbotId: string, userId: number, id: string): Promise<void>;
}

/** The Safety screen as the person: its pack, its rules, the try and the crisis check. */
export interface CopilotSafetyDeps {
  packs(): { id: string; name: string; strength: number }[];
  pack(
    chatbotId: string,
    userId: number,
  ): Promise<{
    id: string | null;
    name: string | null;
    strength: number | null;
  }>;
  setPack(chatbotId: string, userId: number, pack: string): Promise<void>;
  rules(
    chatbotId: string,
    userId: number,
  ): Promise<import('src/bot-draft/home/safety-rules.service').SafetyRulesView>;
  changeRule(
    chatbotId: string,
    userId: number,
    change: Record<string, unknown>,
    version: string,
  ): Promise<void>;
  tryRule(
    chatbotId: string,
    userId: number,
    rule: { kind: 'never' | 'always' | 'handover'; when: string; say?: string },
    message: string,
  ): Promise<{
    reply: string;
    applies: boolean;
    followed: boolean;
    why: string | null;
    failed: boolean;
  }>;
  crisisCheck(
    chatbotId: string,
    userId: number,
    languages?: string[],
  ): Promise<
    {
      language: string;
      status: 'pass' | 'fail' | 'error';
      passed: number;
      total: number;
      failedCases: string[];
      turnedOffAt?: string | null;
    }[]
  >;
}

/**
 * AF3-X: the sandbox (`analyze`). The datasets are read by Ally's code for bots the caller has
 * checked, from one org; the run masks them with that org's key.
 */
export interface CopilotAnalyzeDeps {
  readonly available: boolean;
  orgOf(chatbotIds: string[]): Promise<string | null>;
  datasets(
    chatbotIds: string[],
    /** `usageBots`: the bots whose spend is read (the ones the person made). */
    opts: { usageBots: string[]; names?: string[] },
  ): Promise<Dataset[]>;
  run(input: {
    orgId: string;
    code: string;
    datasets: Dataset[];
    runId?: string;
  }): Promise<AnalyzeRun>;
  /** Keeps a chart's SVG for the panel under its ref and its thread's bot (the relay shows it). */
  keepChart?(owner: string, ref: string, svg: string): Promise<void>;
  /** Step 5: a table's rows, unmasked, for an import card (never sent to a model). */
  keepTable?(owner: string, ref: string, table: AnalysisTable): Promise<void>;
  table?(owner: string, ref: string): Promise<AnalysisTable | null>;
  /** Step 5: the spreadsheets this person gave the Copilot for this bot. */
  uploads?(chatbotId: string, userId: number): Promise<Dataset[]>;
}

/** An analysis's output table as an import reads it: real values, kept in Ally. */
export interface AnalysisTable {
  columns: string[];
  rows: unknown[][];
}
