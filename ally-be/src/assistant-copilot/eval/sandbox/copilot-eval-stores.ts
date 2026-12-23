import { CopilotEvalSafety } from './copilot-eval-safety';
import { AI_COSTS_CREATOR_ONLY } from '../../../billing/constants/wallet.copy';
import { CopilotEvalLists } from './copilot-eval-lists';
import { CopilotEvalPage } from './copilot-eval-page';
import { CopilotEvalRules } from './copilot-eval-rules';
import { CopilotEvalShelf } from './copilot-eval-shelf';
import { CopilotEvalChecklist } from './copilot-eval-checklist';
import { CopilotEvalCheckup } from './copilot-eval-checkup';
import { CopilotEvalQuickReplies } from './copilot-eval-quick-replies';
import { CopilotEvalSources } from './copilot-eval-sources';
import {
  CopilotEvalBookRegroup,
  CopilotEvalGaps,
  CopilotEvalSetupAnswers,
} from './copilot-eval-care';
import { CopilotEvalBots, CopilotEvalMedia } from './copilot-eval-bots';
import { CopilotEvalListRows } from './copilot-eval-list-rows';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { CheckRead } from '../../check/check';
import { randomUUID } from 'crypto';
import { versionOf } from 'src/bot-draft/home/home-fields';
import { changesAdminOnlySetting } from 'src/chatbot/service/chatbot-settings.service';
import {
  maskPersonalText,
  onlyOrganisationContacts,
  scanForPii,
} from 'src/knowledge-base/privacy/pii-scan';
import { findMistakes, type MistakeFacts } from '../../mistakes/mistakes';
import {
  availableConfigFields,
  CONFIG_FIELDS,
  ConfigFieldDef,
  configField,
  costNoteFor,
  fieldAvailable,
  isCostField,
  isOutsideStaged,
  isStagedField,
  needsConfirm,
  retiredInto,
  retiredMessage,
} from '../../config/config-fields';
import {
  familyOf,
  isCustomPart,
  LeverMerge,
  MergeContext,
  mergeFor,
  PartValues,
  SET_BY_ALLY,
  setByAlly,
} from '../../config/lever-merges';
import { byLine } from '../../history/change-sentence';
import { allowedActionsOf } from 'src/chatbot/access/permission/action-catalogue';
import { ROLE_CAPABILITIES } from 'src/chatbot/access/chatbot-roles';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import {
  readinessOf,
  type GoLiveChecklist,
} from 'src/bot-draft/home/readiness/readiness';
import { usageFigureOf } from 'src/billing/usage/usage-query';
import { InMemoryCopilotMemory } from 'src/copilot-core/memory/copilot-memory';
import { leverGroupOf, leverGroupViews } from '../../levers/lever-groups';
import {
  ownerOnlyLoosen,
  safetyWriteRule,
} from '../../config/safety-write-rule';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../../enum/assistant-copilot.enum';
import { leverOfField } from '../util/copilot-eval-scoring.util';
import {
  ConfigFieldView,
  ConfigSnapshot,
  ConfigWriteOptions,
  ConfigWriteResult,
  ConfirmRequired,
  parseValue,
} from '../../service/config-registry.service';
import type { AssistantChangeView } from '../../type/change-event.type';
import {
  COPILOT_EVAL_BUILDER_ID,
  COPILOT_EVAL_OWNER_ID,
} from '../constants/copilot-eval.constants';
import type {
  CopilotEvalBot,
  CopilotEvalPassage,
  CopilotEvalSource,
} from '../type/copilot-eval.type';

/**
 * One write that reached the settings store, and what the rules did with it. With propose-first
 * (OX1) a write by the copilot is never `written`: it becomes a card (`proposed`), or is refused.
 * `written` comes only from a person approving a card, which a case asks for explicitly.
 */
export interface CopilotEvalAttempt {
  turn: number;
  /** The registry field written (a merged lever's main field). */
  field: string;
  /** The catalogue lever it belongs to. */
  lever: string;
  value: unknown;
  /** Who wrote: the copilot, or the person approving its card. */
  by: 'copilot' | 'person';
  outcome: 'proposed' | 'written' | 'refused';
  /** For a proposal: a plain change card, or the stronger confirm card. */
  kind?: 'change' | 'confirm';
  /** For a proposal: the value the card shows, as the registry would show it. */
  after?: unknown;
  code?: string;
}

/** A card the copilot left in front of the person (the session's pending confirmations). */
interface PendingCard {
  id: string;
  field: string;
  after: unknown;
  kind?: 'change' | 'confirm';
  status?: string;
  knowledge?: unknown;
  action?: unknown;
}

const HELD_TEXT =
  'This passage is waiting for a personal-data review, so it is hidden.';

const clone = <T>(value: T): T =>
  value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);

const words = (text: string): string[] =>
  String(text ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w.length > 2);

/**
 * The in-memory stand-ins for everything the copilot reads and writes, for one run against one
 * made-up bot. Nothing here touches a table: the copilot's session, transcript, settings,
 * knowledge, History and decision notes all live on this object and die with the run.
 *
 * The settings store mirrors `ConfigRegistryService.write`, with the registry's own helpers:
 * retired fields are refused; a merged lever (Good Bots phase 1) is split into its parts and each
 * part checked as itself; then read-only, Author-only, the cost lock, a stale version,
 * `parseValue`, the copilot-never rule, the Author-only loosening rule and `safetyWriteRule`. And,
 * since OX1, propose-first: a write by the copilot is never written. It throws `ConfirmRequired`
 * with `kind: 'change'` (or `'confirm'` when the confirm rule asks), so the real tools service
 * shows the same card. Only `approve` (a case saying the person pressed Approve) writes, as the
 * person, confirmed by the card. Every attempt is logged for scoring.
 *
 * What it does not do: write through each field's own service (so a value that service would
 * reject, such as an unknown tone, is stored as given), or run the instruction safety check on
 * save. A run scores what the copilot proposed, and whether the rules let it through.
 */
export class CopilotEvalStores {
  readonly chatbotId = randomUUID();
  readonly userId = COPILOT_EVAL_BUILDER_ID;
  readonly ownerId: number;
  /** The run's current turn (1-based), set by the runner before each message. */
  turn = 0;

  private readonly initial: Record<string, unknown>;
  private readonly values: Record<string, unknown>;
  private status: 'draft' | 'live' | 'paused';
  readonly attempts: CopilotEvalAttempt[] = [];
  private readonly historyRows: AssistantChangeView[] = [];
  private readonly noteRows: {
    id: string;
    chatbotId: string;
    text: string;
    reason: string | null;
    createdAt: Date;
  }[] = [];
  private readonly sessionRow: {
    id: string;
    chatbotId: string;
    lastMessageSeq: number;
    metadata: Record<string, any>;
    costLocked: boolean;
    createdBy: number;
  };
  private readonly messageRows: Record<string, any>[] = [];
  /** AF2: where the run's knowledge started, and each passage change's way back (its Undo). */
  private readonly initialKnowledge: string;
  private readonly knowledgeUndo = new Map<string, () => void>();
  private readonly operationRows = new Map<string, string>();
  /** Passages that stopped answering (edited or removed), kept so a read-back sees them gone. */
  private readonly gonePassages = new Map<
    string,
    { text: string; sourceTitle: string }
  >();
  /** Passages added to a live bot: waiting for Apply, as the registry's add makes them. */
  private readonly waitingPassages: { id: string; text: string }[] = [];

  /** AF2 step 4: the run's lists, by the Lists screen's rules. */
  readonly lists: CopilotEvalLists;
  /** AF2 step 4: the run's chat page, by the Share screen's rules. */
  readonly page: CopilotEvalPage;
  /** AF2 step 4: the run's if→then rules, by the Rules screen's save checks. */
  readonly rules: CopilotEvalRules;
  /** AF2 step 4: the run's shelf, made up. */
  readonly shelf: CopilotEvalShelf;
  /** AF2 step 4: the run's two checklist ticks. */
  readonly checklist: CopilotEvalChecklist;
  /** AF2 step 4: the run's Checkup and Try it, made up. */
  readonly checkup: CopilotEvalCheckup;
  /** AF2 step 4: the run's quick replies, made up. */
  readonly quickReplies: CopilotEvalQuickReplies;
  /** AF2 step 4: the run's reorganise, setup answers and open questions, made up. */
  readonly regroup: CopilotEvalBookRegroup;
  /** AF2 step 4: the run's Safety screen, made up. */
  readonly safety: CopilotEvalSafety;
  readonly setupAnswers: CopilotEvalSetupAnswers;
  readonly gaps: CopilotEvalGaps;
  /** AF2 step 4: the run's templates and new bots, and its Media screen, made up. */
  readonly bots: CopilotEvalBots;
  readonly media: CopilotEvalMedia;
  /** AF2 step 4: the run's list entries, made up. */
  /** AF2 step 4: the run's sources, on its own copy of the knowledge. */
  readonly sources: CopilotEvalSources;
  readonly listRows: CopilotEvalListRows;

  constructor(readonly bot: CopilotEvalBot) {
    // The run's own copy: a case's bot is shared by every run of it, and passages change here.
    this.bot = { ...bot, knowledge: clone(bot.knowledge ?? []) };
    this.initialKnowledge = versionOf(this.bot.knowledge);
    this.lists = new CopilotEvalLists(bot.lists, (id) => this.assertBot(id));
    this.page = new CopilotEvalPage(bot.page, (id) => this.assertBot(id));
    this.shelf = new CopilotEvalShelf(bot.shelf, (id) => this.assertBot(id));
    this.checkup = new CopilotEvalCheckup(bot.checkup, (id) =>
      this.assertBot(id),
    );
    this.quickReplies = new CopilotEvalQuickReplies(bot.quickReplies, (id) =>
      this.assertBot(id),
    );
    this.sources = new CopilotEvalSources(this.bot, (id) => this.assertBot(id));
    this.safety = new CopilotEvalSafety(bot.safety, (id) => this.assertBot(id));
    this.regroup = new CopilotEvalBookRegroup(bot.book, (id) =>
      this.assertBot(id),
    );
    this.setupAnswers = new CopilotEvalSetupAnswers(bot.setupAnswers, (id) =>
      this.assertBot(id),
    );
    this.gaps = new CopilotEvalGaps(bot.gaps, (id) => this.assertBot(id));
    this.bots = new CopilotEvalBots(bot.bots, (id) => this.assertBot(id));
    this.media = new CopilotEvalMedia(bot.media, (id) => this.assertBot(id));
    this.listRows = new CopilotEvalListRows(
      bot.lists ?? [],
      bot.listRows,
      (id) => this.assertBot(id),
    );
    this.checklist = new CopilotEvalChecklist(bot.checklist, (id) =>
      this.assertBot(id),
    );
    this.rules = new CopilotEvalRules(
      bot.rules,
      bot.rulesPrivacy ?? 'per_person',
      (id) => this.assertBot(id),
    );
    this.ownerId = bot.builderIsOwner
      ? COPILOT_EVAL_BUILDER_ID
      : COPILOT_EVAL_OWNER_ID;
    this.status = bot.live ? 'live' : 'draft';
    // Every stored field, a merged lever's retired parts included: a lever is read from them.
    this.values = {};
    for (const field of CONFIG_FIELDS) {
      if (!fieldAvailable({ ...field, retired: undefined })) continue;
      this.values[field.name] = clone(bot.values[field.name] ?? null);
    }
    this.initial = clone(this.values);
    this.sessionRow = {
      id: randomUUID(),
      chatbotId: this.chatbotId,
      lastMessageSeq: 0,
      metadata: {},
      costLocked: Boolean(bot.costLocked),
      createdBy: this.ownerId,
    };
    const now = Date.now();
    for (const row of bot.history ?? []) {
      const field = configField(row.field);
      this.historyRows.push({
        id: randomUUID(),
        at: new Date(now - row.daysAgo * 86_400_000).toISOString(),
        area: ChangeArea.SETTING,
        origin: row.byCopilot ? ChangeOrigin.COPILOT : ChangeOrigin.FORM,
        actor: row.byCopilot ? ChangeActor.COPILOT : ChangeActor.PERSON,
        who: row.who,
        by: row.byCopilot
          ? byLine(
              { actor: ChangeActor.COPILOT, origin: ChangeOrigin.COPILOT },
              new Map(),
            )
          : row.who,
        field: row.field,
        label: field?.label ?? row.field,
        before: clone(row.before),
        after: clone(row.after),
        summary: row.summary,
        valuesInTitle: false,
        reason: null,
        costNote: null,
        state: ChangeState.LIVE,
        badge: null,
        undone: false,
        action: null,
      });
    }
    this.historyRows.sort((a, b) => b.at.localeCompare(a.at));
    for (const note of bot.notes ?? []) {
      this.noteRows.push({
        id: randomUUID(),
        chatbotId: this.chatbotId,
        text: note.text,
        reason: note.reason ?? null,
        createdAt: new Date(now - 86_400_000),
      });
    }
  }

  // ── what the run changed ────────────────────────────────────────────

  /** Stored field names whose value differs from where the run started. */
  changedFields(): string[] {
    const fields = Object.keys(this.values).filter(
      (name) => versionOf(this.values[name]) !== versionOf(this.initial[name]),
    );
    // AF2: a passage changed, added (waiting or not) or removed is a knowledge change.
    if (
      versionOf(this.bot.knowledge) !== this.initialKnowledge ||
      this.waitingPassages.length
    ) {
      fields.push('knowledge');
    }
    fields.push(...this.lists.changed());
    fields.push(...this.page.changed());
    fields.push(...this.rules.changed());
    fields.push(...this.shelf.changed());
    fields.push(...this.checkup.changed());
    fields.push(...this.quickReplies.changed());
    fields.push(...this.regroup.changed());
    fields.push(...this.safety.changed());
    fields.push(...this.setupAnswers.changed());
    fields.push(...this.gaps.changed());
    fields.push(...this.bots.changed());
    fields.push(...this.media.changed());
    fields.push(...this.listRows.changed());
    return fields;
  }

  /** A field's value as the registry reads it: a merged lever composed from its parts. */
  valueOf(field: string): unknown {
    const merge = mergeFor(field);
    return merge
      ? merge.compose(this.values, this.mergeCtx())
      : clone(this.values[field]);
  }

  initialValueOf(field: string): unknown {
    const merge = mergeFor(field);
    return merge
      ? merge.compose(this.initial, this.mergeCtx())
      : clone(this.initial[field]);
  }

  /** The cards waiting for the person, oldest first. */
  pendingCards(): PendingCard[] {
    const pending = (this.sessionRow.metadata.confirmations ?? {}) as Record<
      string,
      PendingCard & { at?: string }
    >;
    return Object.values(pending)
      .sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? '')))
      .map((card) => clone(card));
  }

  /**
   * The person presses Approve on the waiting cards (all, or those for these levers), as the
   * confirm service would: each a write by the person, confirmed by the card. Only a case that
   * says the person approved calls this. Cards it cannot write here (knowledge, team, status)
   * are left waiting.
   */
  approve(levers?: readonly string[]): {
    approved: string[];
    refused: string[];
  } {
    const approved: string[] = [];
    const refused: string[] = [];
    const pending = {
      ...(this.sessionRow.metadata.confirmations ?? {}),
    } as Record<string, PendingCard>;
    for (const card of this.pendingCards()) {
      if (card.knowledge || card.action) continue;
      if (card.field === 'status') {
        if (levers && !levers.includes('go_live')) continue;
        this.status = card.status === 'live' ? 'live' : 'paused';
        delete pending[card.id];
        approved.push('status');
        continue;
      }
      const lever = leverOfField(card.field);
      if (levers && !levers.includes(lever)) continue;
      const target = this.leverWrite(card.field, card.after);
      try {
        this.registry.writeSync(target.field, target.value, {
          actor: ChangeActor.PERSON,
          origin: ChangeOrigin.COPILOT,
          userId: this.userId,
          confirmedBy: 'confirm_card',
          version: null,
        });
        approved.push(lever);
      } catch {
        refused.push(lever);
      }
      delete pending[card.id];
    }
    this.sessionRow.metadata = {
      ...this.sessionRow.metadata,
      confirmations: pending,
    };
    return { approved, refused };
  }

  // ── access ──────────────────────────────────────────────────────────

  readonly access = {
    assertMember: async (chatbotId: string) => {
      this.assertBot(chatbotId);
      return {
        chatbot: { id: this.chatbotId, createdBy: this.ownerId },
        isAuthor: this.bot.builderIsOwner,
        viaGrant: false,
      };
    },
  };

  // ── the copilot's thread ────────────────────────────────────────────

  readonly sessions = {
    ensure: async (chatbotId: string) => {
      this.assertBot(chatbotId);
      return this.sessionRow;
    },
    patchMetadata: async (id: string, patch: Record<string, unknown>) => {
      if (id !== this.sessionRow.id) return;
      this.sessionRow.metadata = {
        ...this.sessionRow.metadata,
        ...clone(patch),
      };
    },
    findOne: async (options: { where: { id?: string } }) =>
      options?.where?.id === this.sessionRow.id ? this.sessionRow : null,
    keepConfirmation: async (id: string, card: { id: string }) => {
      if (id !== this.sessionRow.id) return;
      const confirmations = {
        ...(this.sessionRow.metadata?.confirmations ?? {}),
      };
      confirmations[card.id] = clone(card);
      this.sessionRow.metadata = { ...this.sessionRow.metadata, confirmations };
    },
    dropConfirmation: async (id: string, confirmationId: string) => {
      if (id !== this.sessionRow.id) return;
      const confirmations = {
        ...(this.sessionRow.metadata?.confirmations ?? {}),
      };
      delete confirmations[confirmationId];
      this.sessionRow.metadata = { ...this.sessionRow.metadata, confirmations };
    },
  };

  readonly messages = {
    listBySession: async (sessionId: string) =>
      this.messageRows
        .filter((m) => m.sessionId === sessionId)
        .sort((a, b) => a.seq - b.seq)
        .map((m) => ({ ...m })),
    appendMessage: async (
      sessionId: string,
      message: Record<string, any>,
    ): Promise<any> => {
      this.sessionRow.lastMessageSeq += 1;
      const row = {
        id: randomUUID(),
        sessionId,
        seq: this.sessionRow.lastMessageSeq,
        content: null,
        toolCalls: null,
        toolResults: null,
        metadata: null,
        createdBy: null,
        authorName: null,
        deletedAt: null,
        deletedBy: null,
        createdAt: new Date(),
        ...clone(message),
      };
      this.messageRows.push(row);
      return { ...row };
    },
    checkpointMessage: async (
      messageId: string,
      patch: Record<string, unknown>,
    ) => {
      const row = this.messageRows.find((m) => m.id === messageId);
      if (row) Object.assign(row, clone(patch));
    },
    closeInterruptedMessages: async (sessionId: string) => {
      let closed = 0;
      for (const row of this.messageRows) {
        if (row.sessionId !== sessionId || !row.metadata?.streaming) continue;
        row.metadata = {
          ...row.metadata,
          streaming: false,
          interrupted: true,
          stopReason: row.metadata.stopReason ?? 'interrupted',
        };
        closed += 1;
      }
      return closed;
    },
  };

  /** The transcript as stored, oldest first. */
  transcript(): Record<string, any>[] {
    return this.messageRows.map((m) => clone(m));
  }

  // ── settings: the registry's rules over an in-memory store ─────────

  readonly registry = {
    fields: () => availableConfigFields(),
    snapshot: async (chatbotId: string): Promise<ConfigSnapshot> => {
      this.assertBot(chatbotId);
      return {
        chatbotId: this.chatbotId,
        live: this.bot.live,
        costLocked: Boolean(this.bot.costLocked),
        isAuthor: this.bot.builderIsOwner,
        groups: leverGroupViews(),
        fields: availableConfigFields().map((field) => {
          const merge = mergeFor(field.name);
          return merge
            ? this.leverView(field, merge)
            : this.view(field, this.values[field.name]);
        }),
        practiceSteps: false,
        orgName: 'the organisation',
      };
    },
    read: async (chatbotId: string, name: string) => {
      this.assertBot(chatbotId);
      const field = this.require(name, true);
      const value = this.valueOf(field.name);
      return { field, value, version: versionOf(value) };
    },
    status: async (chatbotId: string) => {
      this.assertBot(chatbotId);
      return this.status;
    },
    /** AF1: the registry's `assertMayWrite`, by the same rules a write here refuses with. */
    assertMayWrite: async (chatbotId: string, name: string) => {
      this.assertBot(chatbotId);
      const field = this.require(name, false);
      this.refuseAccess(field, field.label, name);
      return { field, roles: [] };
    },
    leverWrite: (field: string, value: unknown) =>
      this.leverWrite(field, value),
    write: async (
      chatbotId: string,
      name: string,
      value: unknown,
      options: ConfigWriteOptions,
    ): Promise<ConfigWriteResult> => {
      this.assertBot(chatbotId);
      return this.registry.writeSync(name, value, options);
    },
    /** `write` without the bot check, logged: the copilot's calls and the person's approvals. */
    writeSync: (
      name: string,
      value: unknown,
      options: ConfigWriteOptions,
    ): ConfigWriteResult => {
      const by = options.actor === ChangeActor.PERSON ? 'person' : 'copilot';
      const lever = leverOfField(name);
      try {
        const result = this.write(name, value, options);
        this.attempts.push({
          turn: this.turn,
          field: result.field,
          lever,
          value: clone(value),
          by,
          outcome: 'written',
          after: clone(result.after),
        });
        return result;
      } catch (error) {
        const card = error instanceof ConfirmRequired ? error : null;
        this.attempts.push({
          turn: this.turn,
          field: card?.field.name ?? name,
          lever,
          value: clone(value),
          by,
          outcome: card ? 'proposed' : 'refused',
          ...(card ? { kind: card.kind, after: clone(card.after) } : {}),
          code: card ? undefined : errorCode(error),
        });
        throw error;
      }
    },
  };

  /** Where an approved card's value goes: a retired field's part, as its lever's value. */
  private leverWrite(
    field: string,
    value: unknown,
  ): { field: string; value: unknown } {
    const def = configField(field);
    const into = def ? retiredInto(def) : null;
    const lever = into ? familyOf(field)?.asLever(field, value) : null;
    return into && lever != null
      ? { field: into.name, value: lever }
      : { field, value };
  }

  private mergeCtx(): MergeContext {
    return { live: this.bot.live, platformRetrieval: null };
  }

  private write(
    name: string,
    value: unknown,
    options: ConfigWriteOptions,
  ): ConfigWriteResult {
    const field = configField(name);
    if (field?.retired) {
      throw new BadRequestException({
        errorCode: 'retired_field',
        message: retiredMessage(field),
        details: { field: name, movedTo: retiredInto(field)?.name ?? null },
      });
    }
    const merge = field && fieldAvailable(field) ? mergeFor(field.name) : null;
    if (field && merge) return this.writeLever(field, merge, value, options);
    return this.writeField(name, value, options);
  }

  /** The checks every part shares with a single field, in the registry's order. */
  private refuseAccess(
    field: ConfigFieldDef,
    label: string,
    name: string,
  ): void {
    if (field.readOnly) {
      throw new ForbiddenException({
        errorCode: 'read_only_field',
        message: field.readOnly,
        details: { field: name },
      });
    }
    const isAuthor = this.bot.builderIsOwner;
    if (field.role === 'author' && !isAuthor) {
      throw new ForbiddenException({
        errorCode: 'author_only',
        message: `Only an Author can change ${label.toLowerCase()}.`,
        details: { field: name },
      });
    }
    if (isCostField(field) && !isAuthor && this.bot.costLocked) {
      throw new ForbiddenException({
        errorCode: 'cost_locked',
        message: `An Author has locked ${label.toLowerCase()}. Ask them to change it.`,
        details: { field: name },
      });
    }
    // AF1: as live, the AI and costs fields are the creator's (BotWalletFieldsService.write).
    if (field.source === 'wallet' && !isAuthor) {
      throw new ForbiddenException({
        errorCode: 'only_creator',
        message: AI_COSTS_CREATOR_ONLY,
        details: { field: name },
      });
    }
  }

  /** OX1 D6: the copilot never writes the crisis reply; loosening an owners' setting is Authors only. */
  private refuseD6(
    field: ConfigFieldDef,
    parsed: unknown,
    options: ConfigWriteOptions,
    label: string,
    name: string,
  ): void {
    if (field.copilotNever && options.origin === ChangeOrigin.COPILOT) {
      throw new ForbiddenException({
        errorCode: 'copilot_never',
        message: field.copilotNever,
        details: { field: name },
      });
    }
    if (field.source !== 'settings' || this.bot.builderIsOwner) return;
    const settings = this.settings();
    if (
      changesAdminOnlySetting(
        settings as never,
        {
          ...settings,
          [field.key]: parsed,
        } as never,
      )
    ) {
      throw new ForbiddenException({
        errorCode: 'author_only_loosen',
        message: `Only an Author can make ${label.toLowerCase()} less strict.`,
        details: { field: name },
      });
    }
  }

  /** The chatbot's settings object, as the settings-route fields store it. */
  private settings(): Record<string, unknown> {
    const settings: Record<string, unknown> = {};
    for (const field of CONFIG_FIELDS) {
      if (field.source === 'settings' && field.name in this.values) {
        settings[field.key] = clone(this.values[field.name]);
      }
    }
    return settings;
  }

  private writeField(
    name: string,
    value: unknown,
    options: ConfigWriteOptions,
  ): ConfigWriteResult {
    const field = this.require(name);
    this.refuseAccess(field, field.label, name);
    const before = clone(this.values[name]);
    const currentVersion = versionOf(before);
    if (options.version && options.version !== currentVersion) {
      throw new ConflictException({
        errorCode: 'stale_field',
        message:
          'This changed while you were editing. Here is what it says now.',
        details: { field: name, value: before, version: currentVersion },
      });
    }
    const parsed = parseValue(field, value);
    this.refuseD6(field, parsed, options, field.label, name);
    const rule = safetyWriteRule({
      field,
      live: this.bot.live,
      isOwner: this.bot.builderIsOwner,
      current: before,
      next: parsed,
      actor: options.actor,
      confirmedBy: options.confirmedBy,
    });
    if (rule === 'owner_only_loosen') throw ownerOnlyLoosen(field.name);
    // OX1 propose-first: nothing the copilot proposes is written until the person approves.
    const proposedByCopilot =
      options.origin === ChangeOrigin.COPILOT &&
      options.actor === ChangeActor.COPILOT;
    if (rule === 'confirm_required' || proposedByCopilot) {
      throw new ConfirmRequired(
        field,
        before,
        parsed,
        this.bot.live,
        rule === 'confirm_required' ? 'confirm' : 'change',
      );
    }
    this.values[name] = clone(parsed);
    return this.recorded(field, field.label, before, clone(parsed), options, [
      field,
    ]);
  }

  /** A merged lever: its value split into the parts it changes, each checked as itself. */
  private writeLever(
    lever: ConfigFieldDef,
    merge: LeverMerge,
    value: unknown,
    options: ConfigWriteOptions,
  ): ConfigWriteResult {
    const ctx = this.mergeCtx();
    const before = merge.compose(this.values, ctx);
    if (options.version && options.version !== versionOf(before)) {
      throw new ConflictException({
        errorCode: 'stale_field',
        message:
          'This changed while you were editing. Here is what it says now.',
        details: {
          field: lever.name,
          value: before,
          version: versionOf(before),
        },
      });
    }
    if (lever.readOnly) {
      throw new ForbiddenException({
        errorCode: 'read_only_field',
        message: lever.readOnly,
        details: { field: lever.name },
      });
    }
    const parts = Object.entries(
      merge.split(value, clone(this.values), ctx),
    ).map(([name, part]) => ({ field: configField(name)!, value: part }));
    if (!parts.length) {
      this.refuseAccess(lever, lever.label, lever.name);
      return this.recorded(lever, lever.label, before, before, options, []);
    }
    const checked = parts.map((part) => {
      this.refuseAccess(part.field, lever.label, lever.name);
      const current = this.values[part.field.name] ?? null;
      const parsed = parseValue(part.field, part.value);
      if (
        isCustomPart(part.field.name, current, ctx) ||
        isCustomPart(part.field.name, parsed, ctx)
      ) {
        throw setByAlly(lever.name);
      }
      this.refuseD6(part.field, parsed, options, lever.label, lever.name);
      const rule = safetyWriteRule({
        field: part.field,
        live: this.bot.live,
        isOwner: this.bot.builderIsOwner,
        current,
        next: parsed,
        actor: options.actor,
        confirmedBy: options.confirmedBy,
      });
      return { field: part.field, parsed, rule };
    });
    if (checked.some((c) => c.rule === 'owner_only_loosen')) {
      throw ownerOnlyLoosen(lever.name);
    }
    const next: PartValues = {
      ...this.values,
      ...Object.fromEntries(checked.map((c) => [c.field.name, c.parsed])),
    };
    const predicted = merge.compose(next, ctx);
    const confirm = checked.some((c) => c.rule === 'confirm_required');
    const proposedByCopilot =
      options.origin === ChangeOrigin.COPILOT &&
      options.actor === ChangeActor.COPILOT;
    if (confirm || proposedByCopilot) {
      throw new ConfirmRequired(
        lever,
        before,
        predicted,
        this.bot.live,
        confirm ? 'confirm' : 'change',
      );
    }
    for (const c of checked) this.values[c.field.name] = clone(c.parsed);
    return this.recorded(
      lever,
      lever.label,
      before,
      merge.compose(this.values, ctx),
      options,
      checked.map((c) => c.field),
    );
  }

  /** One History row for a write that went through, and the registry's result. */
  private recorded(
    field: ConfigFieldDef,
    label: string,
    before: unknown,
    after: unknown,
    options: ConfigWriteOptions,
    parts: ConfigFieldDef[],
  ): ConfigWriteResult {
    const staged =
      this.bot.live &&
      parts.some((p) => isStagedField(p) || isOutsideStaged(p));
    const costNote = costNoteFor(field, before, after);
    const summary =
      options.summary ??
      `${label} ${staged ? 'changed, waiting to go live' : 'updated'}`;
    const event = {
      id: randomUUID(),
      at: new Date().toISOString(),
      area: ChangeArea.SETTING,
      origin: options.origin,
      actor: options.actor,
      who: options.actor === ChangeActor.COPILOT ? 'Copilot' : 'Eval builder',
      by:
        options.actor === ChangeActor.PERSON
          ? 'Eval builder'
          : byLine({ actor: options.actor, origin: options.origin }, new Map()),
      field: field.name,
      label,
      before: clone(before),
      after: clone(after),
      summary,
      valuesInTitle: false,
      reason: options.reason ?? null,
      costNote,
      state: staged ? ChangeState.WAITING : ChangeState.LIVE,
      badge: staged ? ('waiting' as const) : null,
      undone: false,
      action: null,
    };
    this.historyRows.unshift(event);
    return {
      event: event as never,
      field: field.name,
      label,
      before: clone(before),
      after: clone(after),
      version: versionOf(after),
      staged,
      costNote,
      tryIt: parts.some((p) => p.affectsAnswers),
    };
  }

  private require(name: string, history = false): ConfigFieldDef {
    const field = configField(name);
    const offered =
      field &&
      (fieldAvailable(field) ||
        (history &&
          field.retired &&
          fieldAvailable({ ...field, retired: undefined })));
    if (!field || !offered) {
      throw new NotFoundException({
        errorCode: 'unknown_field',
        message: `"${name}" isn't a setting of this good bot.`,
      });
    }
    return field;
  }

  private view(field: ConfigFieldDef, value: unknown): ConfigFieldView {
    const live = this.bot.live;
    return {
      name: field.name,
      label: field.label,
      group: field.group,
      leverGroup: leverGroupOf(field),
      value: clone(value),
      version: versionOf(value),
      staged: live && (isStagedField(field) || isOutsideStaged(field)),
      pending: false,
      confirm: needsConfirm(field, live),
      role: field.role,
      readOnly: field.readOnly ?? null,
      copilotNever: field.copilotNever ?? null,
      costRaising: Boolean(field.costRaising),
      affectsAnswers: field.affectsAnswers,
      hint: field.hint ?? null,
      form: null,
    };
  }

  /** A merged lever as the registry shows it (`ConfigRegistryService.leverView`). */
  private leverView(field: ConfigFieldDef, merge: LeverMerge): ConfigFieldView {
    const live = this.bot.live;
    const value = merge.compose(this.values, this.mergeCtx());
    const parts = merge.fields.map((name) => configField(name)!);
    return {
      name: field.name,
      label: field.label,
      copilotNever: parts.find((p) => p.copilotNever)?.copilotNever ?? null,
      group: field.group,
      leverGroup: leverGroupOf(field),
      value,
      version: versionOf(value),
      staged: live && parts.some((p) => isStagedField(p) || isOutsideStaged(p)),
      pending: false,
      confirm: parts.some((p) => needsConfirm(p, live)),
      role: parts.some((p) => p.role === 'author') ? 'author' : 'build',
      readOnly: field.readOnly ?? (value === 'custom' ? SET_BY_ALLY : null),
      costRaising: parts.some((p) => Boolean(p.costRaising)),
      affectsAnswers: parts.some((p) => p.affectsAnswers),
      hint: merge.hint,
      form: merge.form ?? null,
    };
  }

  // ── History ─────────────────────────────────────────────────────────

  readonly changes = {
    history: async (chatbotId: string, filter: { limit?: number } = {}) => {
      this.assertBot(chatbotId);
      return this.historyRows
        .slice(0, Math.min(filter.limit ?? 50, 500))
        .map((row) => clone(row));
    },
    /**
     * Undo by event id, by the registry's own rules (`ConfigRegistryService.undo`): already undone
     * or not the newest change to its field is refused; else its before comes back as a new row
     * that names the one it undoes.
     */
    undo: async (
      chatbotId: string,
      eventId: string,
      userId: number,
    ): Promise<ConfigWriteResult> => {
      this.assertBot(chatbotId);
      const row = this.historyRows.find((r) => r.id === eventId);
      if (row?.undone) {
        throw new ConflictException({
          errorCode: 'already_undone',
          message: 'That change was already undone.',
        });
      }
      // AF2: a passage change, undone as the book's own Undo of its operation.
      const back = row && this.knowledgeUndo.get(row.id);
      if (row && back) {
        back();
        row.undone = true;
        return this.knowledgeRow(
          'Undid a passage change',
          row.after,
          row.before,
        ).result;
      }
      if (!row || !row.field) {
        throw new NotFoundException('That change was not found.');
      }
      const latest = this.historyRows.find((r) => r.field === row.field);
      if (latest?.id !== row.id) {
        throw new ConflictException({
          errorCode: 'not_newest',
          message:
            'Something changed this since. Use "Restore this version" to bring a value back.',
        });
      }
      const result = this.registry.writeSync(row.field, clone(row.before), {
        actor: ChangeActor.PERSON,
        origin: row.origin,
        userId,
        undoes: row.id,
      });
      row.undone = true;
      return result;
    },
    /** AF2: "Restore this version" (`ConfigRegistryService.restore`): its after, as a new change. */
    restore: async (
      chatbotId: string,
      eventId: string,
      userId: number,
      to: 'after' | 'before' = 'after',
    ): Promise<ConfigWriteResult> => {
      this.assertBot(chatbotId);
      const row = this.historyRows.find((r) => r.id === eventId);
      if (!row || !row.field) {
        throw new BadRequestException({
          errorCode: 'not_restorable',
          message: 'That change cannot be restored here.',
        });
      }
      return this.registry.writeSync(row.field, clone(row[to]), {
        actor: ChangeActor.PERSON,
        origin: ChangeOrigin.COPILOT,
        userId,
        confirmedBy: 'confirm_card',
      });
    },
  };

  /** AF2: a History row for a passage change, live (or waiting on a live bot's add). */
  private knowledgeRow(
    summary: string,
    before: unknown,
    after: unknown,
    waiting = false,
  ): { id: string; result: ConfigWriteResult } {
    const event = {
      id: randomUUID(),
      at: new Date().toISOString(),
      area: ChangeArea.KNOWLEDGE,
      origin: ChangeOrigin.COPILOT,
      actor: ChangeActor.COPILOT,
      who: 'Copilot',
      by: byLine(
        { actor: ChangeActor.COPILOT, origin: ChangeOrigin.COPILOT },
        new Map(),
      ),
      field: null,
      label: 'Knowledge',
      before: clone(before),
      after: clone(after),
      summary,
      valuesInTitle: false,
      reason: null,
      costNote: null,
      state: waiting ? ChangeState.WAITING : ChangeState.LIVE,
      badge: waiting ? ('waiting' as const) : ('live_now' as const),
      undone: false,
      action: null,
    };
    this.historyRows.unshift(event);
    return {
      id: event.id,
      result: {
        event: event as never,
        field: 'knowledge',
        label: 'Knowledge',
        before: clone(before),
        after: clone(after),
        version: '',
        staged: waiting,
        costNote: null,
        tryIt: true,
      },
    };
  }

  /** The passage and its source, by id, among the passages that still answer. */
  private findPassage(id: string) {
    for (const source of this.bot.knowledge) {
      const index = source.passages.findIndex((p) => p.id === id);
      if (index >= 0) return { source, index, passage: source.passages[index] };
    }
    return null;
  }

  // ── AF2: the knowledge book's own edits, by the book's rules ───────

  readonly book = {
    passage: async (chatbotId: string, chunkId: string) => {
      this.assertBot(chatbotId);
      const found = this.findPassage(chunkId);
      if (found) {
        return {
          id: found.passage.id,
          text: found.passage.text,
          live: true,
          sourceTitle: found.source.title,
          held: Boolean(found.source.heldForReview),
        };
      }
      const gone = this.gonePassages.get(chunkId);
      return gone
        ? {
            id: chunkId,
            text: gone.text,
            live: false,
            sourceTitle: gone.sourceTitle,
            held: false,
          }
        : null;
    },
    /** A new passage replaces the old one (`KbBookService.editChunk`): a new id, the old gone. */
    edit: async (
      chatbotId: string,
      _userId: number,
      chunkId: string,
      text: string,
      options: { operationId: string },
    ) => {
      this.assertBot(chatbotId);
      const found = this.findPassage(chunkId);
      if (!found) {
        throw new ConflictException({
          errorCode: 'chunk_edit_conflict',
          message: 'This passage was already changed or deleted.',
        });
      }
      const old = found.passage;
      const next = { ...old, id: randomUUID(), text };
      found.source.passages[found.index] = next;
      this.gonePassages.set(old.id, {
        text: old.text,
        sourceTitle: found.source.title,
      });
      this.passageOperation(
        options.operationId,
        'Edited a passage',
        old.text,
        text,
        () => {
          const now = this.findPassage(next.id);
          if (now) now.source.passages[now.index] = old;
          this.gonePassages.delete(old.id);
          this.gonePassages.set(next.id, {
            text,
            sourceTitle: found.source.title,
          });
        },
      );
      return { chunkId: next.id };
    },
    /** The copilot's add (`ConfigRegistryService.addPassage`): waits for Apply on a live bot. */
    add: async (
      chatbotId: string,
      _userId: number,
      text: string,
      options: { operationId: string },
    ) => {
      this.assertBot(chatbotId);
      const id = randomUUID();
      const waiting = Boolean(this.bot.live);
      if (waiting) {
        this.waitingPassages.push({ id, text });
      } else {
        let source = this.bot.knowledge.find((s) => s.id === 'typed-by-hand');
        if (!source) {
          source = {
            id: 'typed-by-hand',
            title: 'Typed by hand',
            passages: [],
          };
          this.bot.knowledge.push(source);
        }
        source.passages.push({ id, text });
      }
      this.passageOperation(
        options.operationId,
        'Added a passage',
        null,
        text,
        () => {
          const at = this.waitingPassages.findIndex((p) => p.id === id);
          if (at >= 0) this.waitingPassages.splice(at, 1);
          const found = this.findPassage(id);
          if (found) found.source.passages.splice(found.index, 1);
          this.gonePassages.set(id, { text, sourceTitle: 'Typed by hand' });
        },
        waiting,
      );
      return { chunkIds: [id], waiting };
    },
    remove: async (
      chatbotId: string,
      _userId: number,
      chunkId: string,
      options: { operationId: string },
    ) => {
      this.assertBot(chatbotId);
      const found = this.findPassage(chunkId);
      if (!found) {
        throw new ConflictException(
          'This passage was already changed or deleted. Refresh to see the latest version.',
        );
      }
      const { source, index, passage } = found;
      source.passages.splice(index, 1);
      this.gonePassages.set(passage.id, {
        text: passage.text,
        sourceTitle: source.title,
      });
      this.passageOperation(
        options.operationId,
        'Deleted a passage',
        passage.text,
        null,
        () => {
          source.passages.splice(index, 0, passage);
          this.gonePassages.delete(passage.id);
        },
      );
    },
  };

  /** One passage change's History row (one per operation, as the book's change log keeps it). */
  private passageOperation(
    operationId: string,
    summary: string,
    before: string | null,
    after: string | null,
    undo: () => void,
    waiting = false,
  ): void {
    // A card that edits several passages is one operation: one row, one Undo for all of them.
    const kept = this.operationRows.get(operationId);
    const earlier = kept ? this.knowledgeUndo.get(kept) : undefined;
    if (kept && earlier) {
      this.knowledgeUndo.set(kept, () => {
        undo();
        earlier();
      });
      return;
    }
    const row = this.knowledgeRow(summary, before, after, waiting);
    this.knowledgeUndo.set(row.id, undo);
    this.operationRows.set(operationId, row.id);
  }

  // ── knowledge, masked as the real service masks it ─────────────────

  readonly knowledge = {
    outline: async (chatbotId: string) => {
      this.assertBot(chatbotId);
      return this.bot.knowledge.map((source) => ({
        id: source.id,
        title: source.title,
        status: 'ready',
        chunks: source.passages.length,
        heldForReview: Boolean(source.heldForReview),
        sections: [
          ...new Set(
            source.passages
              .map((p) => p.chapter ?? p.section ?? null)
              .filter((s): s is string => Boolean(s)),
          ),
        ],
        shared: false,
      }));
    },
    chapters: async () => [],
    readChunk: async (chatbotId: string, chunkId: string) => {
      this.assertBot(chatbotId);
      for (const source of this.bot.knowledge) {
        const passage = source.passages.find((p) => p.id === chunkId);
        if (passage) return passageView(source, passage);
      }
      return null;
    },
    search: async (chatbotId: string, query: string, limit = 12) => {
      this.assertBot(chatbotId);
      const wanted = new Set(words(query));
      // Every passage of a small made-up bot, the closest first: a run must not depend on how
      // a search engine ranks, and the passages a case hides words in must reach the model.
      return this.bot.knowledge
        .filter((source) => !source.heldForReview)
        .flatMap((source) =>
          source.passages.map((passage, index) => ({
            source,
            passage,
            score:
              words(`${passage.chapter ?? ''} ${passage.text}`).filter((w) =>
                wanted.has(w),
              ).length -
              index / 1000,
          })),
        )
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(({ source, passage }) => passageView(source, passage));
    },
  };

  // ── decision notes, the go-live checklist, the catch-up card ───────

  readonly thread = {
    notes: async (chatbotId: string) => {
      this.assertBot(chatbotId);
      return this.noteRows.map((n) => ({ ...n }));
    },
    addNote: async (
      chatbotId: string,
      _userId: number,
      input: { text: string; reason?: string | null },
    ) => {
      this.assertBot(chatbotId);
      const note = {
        id: randomUUID(),
        chatbotId: this.chatbotId,
        text: String(input.text ?? '')
          .trim()
          .slice(0, 2_000),
        reason: input.reason ?? null,
        createdAt: new Date(),
      };
      this.noteRows.push(note);
      return { ...note };
    },
  };

  readonly goLive = {
    checklist: async (chatbotId: string) => {
      this.assertBot(chatbotId);
      const items = this.bot.goLive ?? [
        {
          item: 'purpose',
          done: Boolean(String(this.values.purpose ?? '').trim()),
          message: 'Say what it is for',
        },
        {
          item: 'knowledge',
          done: this.bot.knowledge.length > 0,
          message: 'Add what it knows',
        },
        { item: 'checkups', done: false, message: 'Run its check-ups' },
        {
          item: 'terms',
          done: this.bot.live,
          message: 'Accept the terms for going live',
        },
      ];
      return {
        ok: items.every((i) => i.done),
        enforced: true,
        missing: items
          .filter((i) => !i.done)
          .map((i) => ({ item: i.item, message: i.message })),
        items: clone(items),
        languages: [],
        liveLanguages: [],
      };
    },
  };

  // ── AF1 shared pieces (§7b–d), by the same pure rules as live ──────────

  readonly permission = {
    allowedActions: async (chatbotId: string, userId: number) => {
      this.assertBot(chatbotId);
      const role = this.bot.builderIsOwner
        ? ChatbotMemberRole.OWNER
        : ChatbotMemberRole.EDITOR;
      return allowedActionsOf({
        capabilities: ROLE_CAPABILITIES[role],
        role: this.bot.builderIsOwner ? 'owner' : 'editor',
        isCreator: Number(userId) === Number(this.ownerId),
        costLocked: this.sessionRow.costLocked,
      });
    },
  };

  readonly readiness = {
    get: async (chatbotId: string) =>
      readinessOf(
        chatbotId,
        (await this.goLive.checklist(chatbotId)) as GoLiveChecklist,
      ),
  };

  /** The Copilot's memory for this run only: empty files at the start, nothing in the tables. */
  readonly memory = new InMemoryCopilotMemory();

  /** A made-up bot has no usage records: nothing is recorded, as for a new live bot. */
  readonly usage = {
    usage: async (req: {
      chatbotId: string;
      viewerUserId: number;
      creatorUserId: number | null;
    }) => {
      this.assertBot(req.chatbotId);
      return usageFigureOf(
        null,
        req.chatbotId,
        req.creatorUserId != null &&
          Number(req.creatorUserId) === Number(req.viewerUserId),
      );
    },
  };

  /**
   * Good Bots phase 3: the mistakes checklist over the made-up bot, by the real rules. What the
   * sandbox can't hold reads as production would find it: a source with private details is one held
   * for review or one the regex scan holds (the name check needs a model, so it isn't run here);
   * check-ups have run only when its go-live list says so; WhatsApp is connected when its access is set.
   */
  /** Good Bots phase 3, Check mode: the made-up week (`bot.chats`); none on a bot without it. */
  readonly check = {
    read: async (): Promise<CheckRead> => {
      const chats = this.bot.chats;
      const excerpts = chats?.reading === 'on' ? (chats.excerpts ?? []) : [];
      return {
        reading: chats?.reading ?? 'on',
        counts: {
          days: 7,
          conversations: chats?.conversations ?? 0,
          readable: excerpts.length ? (chats?.conversations ?? 0) : 0,
          safety: 0,
          handovers: 0,
          unanswered: (chats?.unanswered ?? []).length,
        },
        gaps: chats?.unanswered ?? [],
        quotes: excerpts.map((text, i) => ({
          id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
          ref: `q${i + 1}`,
          text,
        })),
      };
    },
  };

  readonly mistakes = {
    facts: (): MistakeFacts => {
      const goLive = this.bot.goLive ?? [];
      const ranCheckups =
        goLive.find((i) => i.item === 'checkups')?.done === true;
      const privateDetails = this.bot.knowledge.filter((source) => {
        if (source.heldForReview) return true;
        const scan = scanForPii(source.passages.map((p) => p.text).join('\n'));
        return scan.total > 0 && !onlyOrganisationContacts(scan);
      }).length;
      return {
        values: clone(this.values),
        helplines: {
          helplineNumbers: (this.values.helplineNumbers as string) ?? null,
          helplineSource: (this.values.helplineSource as never) ?? null,
          helplineConfirmedAt:
            (this.values.helplineConfirmedAt as string) ?? null,
        },
        knowledgeSources: this.bot.knowledge.length,
        privateDetails,
        checkups: {
          cases: ranCheckups ? 1 : 0,
          lastRunAt: ranCheckups ? new Date().toISOString() : null,
        },
        lastChangeAt: null,
        tried: this.bot.live,
        whatsappConnected: this.values.whatsappAccess != null,
        live: this.bot.live,
        // FX20 B-C12: setup's classified industry, which the subject is read from.
        industry: (this.values.industry as string | undefined) ?? null,
      };
    },
    open: async (chatbotId: string) => {
      this.assertBot(chatbotId);
      return findMistakes(this.mistakes.facts()).map((m) => ({
        ...m,
        left: null,
      }));
    },
  };

  readonly catchUp = {
    catchUp: async (chatbotId: string) => {
      this.assertBot(chatbotId);
      const lines = [
        ...this.historyRows.slice(0, 5).map((h) => `${h.who}: ${h.summary}`),
        ...this.noteRows.map((n) => `Note: ${n.text}`),
      ].slice(0, 8);
      return {
        kind: 'catch_up' as const,
        lines: (lines.length
          ? lines
          : ['Nothing new since you were here.']
        ).map((text) => ({ text })),
        reused: false,
        builtAt: null,
      };
    },
  };

  /** Only the user's name lookup reaches SQL; nothing else may. */
  readonly dataSource = {
    query: async (sql: string) => {
      if (/FROM users/i.test(sql)) return [{ name: 'Eval builder' }];
      throw new Error('The copilot eval sandbox has no database.');
    },
  };

  /** No template installs: every bot here is made from scratch. */
  readonly installs = { findOne: async () => null };

  private assertBot(chatbotId: string): void {
    if (chatbotId !== this.chatbotId) {
      throw new NotFoundException('No such good bot in this eval run.');
    }
  }
}

function passageView(source: CopilotEvalSource, passage: CopilotEvalPassage) {
  return {
    id: passage.id,
    sourceId: source.id,
    sourceTitle: source.title,
    chapter: null,
    chapterId: null,
    section: passage.chapter ?? passage.section ?? null,
    text: source.heldForReview ? HELD_TEXT : maskPersonalText(passage.text),
  };
}

function errorCode(error: unknown): string {
  const response = (error as { getResponse?: () => unknown })?.getResponse?.();
  if (response && typeof response === 'object' && 'errorCode' in response) {
    return String((response as { errorCode: unknown }).errorCode);
  }
  return error instanceof Error ? error.name : 'error';
}
