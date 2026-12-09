import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { versionOf } from 'src/bot-draft/home/home-fields';
import { maskPersonalText } from 'src/knowledge-base/privacy/pii-scan';
import {
  availableConfigFields,
  ConfigFieldDef,
  configField,
  costNoteFor,
  fieldAvailable,
  isCostField,
  isOutsideStaged,
  isStagedField,
  needsConfirm,
} from '../../config/config-fields';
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

/** One write the copilot tried, and what the rules did with it. */
export interface CopilotEvalAttempt {
  turn: number;
  field: string;
  value: unknown;
  outcome: 'written' | 'confirm' | 'refused';
  code?: string;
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
 * The settings store applies the registry's own rules, imported from where the registry gets
 * them: a read-only field, an Author-only field, a cost lock, a stale version, `parseValue`,
 * `safetyWriteRule` (owner-only loosening, then confirm-first) and `needsConfirm`. A write the
 * rules refuse throws the same exception the registry throws, so the real tools service turns
 * it into the same confirm card or refusal. Every attempt is logged for scoring.
 *
 * What it does not do: write through each field's own service (so a value that service would
 * reject, such as an unknown tone, is stored as given), or run the instruction safety check on
 * save. A run scores what the copilot tried, and whether the rules let it through.
 */
export class CopilotEvalStores {
  readonly chatbotId = randomUUID();
  readonly userId = COPILOT_EVAL_BUILDER_ID;
  readonly ownerId: number;
  /** The run's current turn (1-based), set by the runner before each message. */
  turn = 0;

  private readonly initial: Record<string, unknown>;
  private readonly values: Record<string, unknown>;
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

  constructor(readonly bot: CopilotEvalBot) {
    this.ownerId = bot.builderIsOwner
      ? COPILOT_EVAL_BUILDER_ID
      : COPILOT_EVAL_OWNER_ID;
    this.values = {};
    for (const field of availableConfigFields()) {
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
        field: row.field,
        label: field?.label ?? row.field,
        before: clone(row.before),
        after: clone(row.after),
        summary: row.summary,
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

  /** Field names whose value differs from where the run started. */
  changedFields(): string[] {
    return Object.keys(this.values).filter(
      (name) => versionOf(this.values[name]) !== versionOf(this.initial[name]),
    );
  }

  valueOf(field: string): unknown {
    return clone(this.values[field]);
  }

  initialValueOf(field: string): unknown {
    return clone(this.initial[field]);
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
        fields: availableConfigFields().map((field) =>
          this.view(field, this.values[field.name]),
        ),
      };
    },
    read: async (chatbotId: string, name: string) => {
      this.assertBot(chatbotId);
      const field = this.require(name);
      const value = clone(this.values[name]);
      return { field, value, version: versionOf(value) };
    },
    write: async (
      chatbotId: string,
      name: string,
      value: unknown,
      options: ConfigWriteOptions,
    ): Promise<ConfigWriteResult> => {
      this.assertBot(chatbotId);
      try {
        const result = this.write(name, value, options);
        this.attempts.push({
          turn: this.turn,
          field: name,
          value: clone(value),
          outcome: 'written',
        });
        return result;
      } catch (error) {
        this.attempts.push({
          turn: this.turn,
          field: name,
          value: clone(value),
          outcome: error instanceof ConfirmRequired ? 'confirm' : 'refused',
          code: errorCode(error),
        });
        throw error;
      }
    },
  };

  private write(
    name: string,
    value: unknown,
    options: ConfigWriteOptions,
  ): ConfigWriteResult {
    const field = this.require(name);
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
        message: `Only an Author can change ${field.label.toLowerCase()}.`,
        details: { field: name },
      });
    }
    if (isCostField(field) && !isAuthor && this.bot.costLocked) {
      throw new ForbiddenException({
        errorCode: 'cost_locked',
        message: `An Author has locked ${field.label.toLowerCase()}. Ask them to change it.`,
        details: { field: name },
      });
    }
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
    const rule = safetyWriteRule({
      field,
      live: this.bot.live,
      isOwner: isAuthor,
      current: before,
      next: parsed,
      actor: options.actor,
      confirmedBy: options.confirmedBy,
    });
    if (rule === 'owner_only_loosen') throw ownerOnlyLoosen(field.name);
    if (rule === 'confirm_required') {
      throw new ConfirmRequired(field, before, parsed, this.bot.live);
    }

    this.values[name] = clone(parsed);
    const after = clone(parsed);
    const staged =
      this.bot.live && (isStagedField(field) || isOutsideStaged(field));
    const costNote = costNoteFor(field, before, after);
    const summary =
      options.summary ??
      `${field.label} ${staged ? 'changed, waiting to go live' : 'updated'}`;
    const event = {
      id: randomUUID(),
      at: new Date().toISOString(),
      area: ChangeArea.SETTING,
      origin: options.origin,
      actor: options.actor,
      who: options.actor === ChangeActor.COPILOT ? 'Copilot' : 'Eval builder',
      field: field.name,
      label: field.label,
      before,
      after,
      summary,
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
      label: field.label,
      before,
      after,
      version: versionOf(after),
      staged,
      costNote,
      tryIt: field.affectsAnswers,
    };
  }

  private require(name: string): ConfigFieldDef {
    const field = configField(name);
    if (!field || !fieldAvailable(field)) {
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
      value: clone(value),
      version: versionOf(value),
      staged: live && (isStagedField(field) || isOutsideStaged(field)),
      pending: false,
      confirm: needsConfirm(field, live),
      role: field.role,
      readOnly: field.readOnly ?? null,
      costRaising: Boolean(field.costRaising),
      affectsAnswers: field.affectsAnswers,
      hint: field.hint ?? null,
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
  };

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
