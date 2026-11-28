import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AssistantHomeService } from 'src/bot-draft/home/assistant-home.service';
import { versionOf } from 'src/bot-draft/home/home-fields';
import {
  WorkingCopyContext,
  WorkingCopyService,
} from 'src/bot-draft/working-copy/working-copy.service';
import { BotDraftActor } from 'src/bot-draft/enum/bot-draft.enum';
import {
  ChatbotAccessMode,
  ChatbotAnswerMode,
  ChatbotCapability,
  ChatbotMemberRole,
} from 'src/chatbot/enum/chatbot.enum';
import { can } from 'src/chatbot/access/chatbot-roles';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ChatbotService } from 'src/chatbot/service/chatbot.service';
import { ChatbotSettingsService } from 'src/chatbot/service/chatbot-settings.service';
import { Chatbot } from 'src/chatbot/entity/chatbot.entity';
import { LedgerService } from 'src/billing/service/ledger.service';
import { AssistantCopilotSession } from '../entity/assistant-copilot-session.entity';
import { AssistantChangeEvent } from '../entity/assistant-change-event.entity';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';
import {
  CONFIG_FIELDS,
  ConfigFieldDef,
  configField,
  costNoteFor,
  isCostField,
  isStagedField,
  needsConfirm,
} from '../config/config-fields';
import { ChangeEventService } from './change-event.service';

/** One field as the copilot and the form read it. */
export interface ConfigFieldView {
  name: string;
  label: string;
  group: string;
  value: unknown;
  version: string;
  /** Waits for Apply on a live assistant. */
  staged: boolean;
  /** A change asks the person first. */
  confirm: boolean;
  role: 'build' | 'author';
  readOnly: string | null;
  costRaising: boolean;
  affectsAnswers: boolean;
  hint: string | null;
}

export interface ConfigSnapshot {
  chatbotId: string;
  live: boolean;
  costLocked: boolean;
  /** The caller may change Author-only fields. */
  isAuthor: boolean;
  fields: ConfigFieldView[];
}

export interface ConfigWriteOptions {
  actor: ChangeActor;
  origin: ChangeOrigin;
  userId: number;
  /** The version the change was based on; null takes the current value as its base. */
  version?: string | null;
  reason?: string | null;
  copilotMessageId?: string | null;
  /** The person clicked a confirm card (or Undo): a confirm-only field may be written. */
  confirmed?: boolean;
  /** For an undo or restore: the event this one reverses. */
  undoes?: string | null;
  summary?: string;
}

export interface ConfigWriteResult {
  event: AssistantChangeEvent;
  field: string;
  label: string;
  before: unknown;
  after: unknown;
  version: string;
  /** On a live assistant, waiting for Apply. */
  staged: boolean;
  costNote: string | null;
  /** The change shapes answers: offer "Try it". */
  tryIt: boolean;
}

/** A write the person must confirm first (C6). The copilot turns it into a confirm card. */
export class ConfirmRequired extends HttpException {
  constructor(
    readonly field: ConfigFieldDef,
    readonly before: unknown,
    readonly after: unknown,
    readonly live: boolean,
  ) {
    super(
      {
        errorCode: 'confirm_required',
        message: `Changing ${field.label.toLowerCase()} needs your confirmation.`,
        details: { field: field.name },
      },
      HttpStatus.CONFLICT,
    );
  }
}

/**
 * The config registry (P4): reads every field of an assistant, and writes any one of them
 * through the service that already owns it, recording one change event with its inverse. The
 * copilot's write tool, the confirm cards, Undo and "restore this value" all come through here.
 */
@Injectable()
export class ConfigRegistryService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: ChatbotAccessService,
    private readonly workingCopy: WorkingCopyService,
    private readonly home: AssistantHomeService,
    private readonly chatbots: ChatbotService,
    private readonly settings: ChatbotSettingsService,
    private readonly ledger: LedgerService,
    private readonly changes: ChangeEventService,
  ) {}

  fields(): ConfigFieldDef[] {
    return CONFIG_FIELDS;
  }

  /** Every field's value and version. Needs the build capability. */
  async snapshot(chatbotId: string, userId: number): Promise<ConfigSnapshot> {
    const { roles } = await this.access.assertCan(
      chatbotId,
      ChatbotCapability.BUILD,
      userId,
    );
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const homeFields = await this.homeFields(chatbotId);
    const userLimits = await this.userLimits(chatbotId);
    const session = await this.session(chatbotId);
    const fields = CONFIG_FIELDS.map((field) => {
      const value = this.readFrom(field, ctx, homeFields, userLimits);
      return this.view(field, value, ctx.live);
    });
    return {
      chatbotId,
      live: ctx.live,
      costLocked: Boolean(session?.costLocked),
      isAuthor: can(roles, ChatbotCapability.MANAGE_PEOPLE),
      fields,
    };
  }

  /** One field's current value and version. */
  async read(
    chatbotId: string,
    name: string,
  ): Promise<{ field: ConfigFieldDef; value: unknown; version: string }> {
    const field = this.require(name);
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const value = await this.readOne(field, ctx);
    return { field, value, version: versionOf(value) };
  }

  /**
   * Write one field through its own service and record the change. Refuses: an unknown or
   * read-only field; a field above the caller's role; a cost setting the Author locked, for an
   * Editor; a stale base version; and, without `confirmed`, a field that asks first.
   */
  async write(
    chatbotId: string,
    name: string,
    value: unknown,
    options: ConfigWriteOptions,
  ): Promise<ConfigWriteResult> {
    const field = this.require(name);
    if (field.readOnly) {
      throw new ForbiddenException({
        errorCode: 'read_only_field',
        message: field.readOnly,
        details: { field: name },
      });
    }
    const { roles } = await this.access.assertCan(
      chatbotId,
      ChatbotCapability.BUILD,
      options.userId,
    );
    const isAuthor = can(roles, ChatbotCapability.MANAGE_PEOPLE);
    if (field.role === 'author' && !isAuthor) {
      throw new ForbiddenException({
        errorCode: 'author_only',
        message: `Only an Author can change ${field.label.toLowerCase()}.`,
        details: { field: name },
      });
    }
    if (isCostField(field) && !isAuthor) {
      const session = await this.session(chatbotId);
      if (session?.costLocked) {
        throw new ForbiddenException({
          errorCode: 'cost_locked',
          message: `An Author has locked ${field.label.toLowerCase()}. Ask them to change it.`,
          details: { field: name },
        });
      }
    }

    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const before = await this.readOne(field, ctx);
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
    if (needsConfirm(field, ctx.live) && !options.confirmed) {
      throw new ConfirmRequired(field, before, parsed, ctx.live);
    }

    await this.writeTo(field, ctx, parsed, currentVersion, options, before);

    const fresh = await this.workingCopy.forChatbot(chatbotId);
    const after = await this.readOne(field, fresh);
    const staged = fresh.live && isStagedField(field);
    const costNote = costNoteFor(field, before, after);
    const event = await this.changes.record({
      chatbotId,
      area: ChangeArea.SETTING,
      origin: options.origin,
      actor: options.actor,
      userId: options.userId,
      field: field.name,
      label: field.label,
      before,
      after,
      summary:
        options.summary ??
        `${field.label} ${staged ? 'changed, waiting to go live' : 'updated'}`,
      reason: options.reason ?? null,
      costNote,
      state: staged ? ChangeState.WAITING : ChangeState.LIVE,
      undoes: options.undoes ?? null,
      copilotMessageId: options.copilotMessageId ?? null,
    });
    return {
      event,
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

  /**
   * Undo the newest change to a field (C7): its before comes back, at once, as a new change that
   * says what it undid. An older change is restored instead (`restore`).
   */
  async undo(
    chatbotId: string,
    eventId: string,
    userId: number,
  ): Promise<ConfigWriteResult> {
    const event = await this.changes.get(chatbotId, eventId);
    if (event.area !== ChangeArea.SETTING || !event.field) {
      throw new BadRequestException({
        errorCode: 'not_undoable',
        message: 'That change cannot be undone here.',
      });
    }
    if (event.undoneBy) {
      throw new ConflictException({
        errorCode: 'already_undone',
        message: 'That change was already undone.',
      });
    }
    const latest = await this.changes.latestFor(chatbotId, event.field);
    if (latest?.id !== event.id) {
      throw new ConflictException({
        errorCode: 'not_newest',
        message:
          'Something changed this since. Use "Restore this version" to bring a value back.',
        details: { field: event.field },
      });
    }
    const result = await this.write(chatbotId, event.field, event.before, {
      actor: ChangeActor.PERSON,
      origin: event.origin,
      userId,
      confirmed: true,
      undoes: event.id,
      summary: `Undid: ${event.summary}`,
    });
    await this.changes.markUndone(event.id, result.event.id);
    return result;
  }

  /** "Restore this version": the value an older change set comes back, as a new change. */
  async restore(
    chatbotId: string,
    eventId: string,
    userId: number,
    to: 'after' | 'before' = 'after',
  ): Promise<ConfigWriteResult> {
    const event = await this.changes.get(chatbotId, eventId);
    if (event.area !== ChangeArea.SETTING || !event.field) {
      throw new BadRequestException({
        errorCode: 'not_restorable',
        message: 'That change cannot be restored here.',
      });
    }
    const day = new Date(event.at).toISOString().slice(0, 10);
    return this.write(
      chatbotId,
      event.field,
      to === 'after' ? event.after : event.before,
      {
        actor: ChangeActor.PERSON,
        origin: ChangeOrigin.FORM,
        userId,
        confirmed: true,
        summary: `Restored ${event.label ?? event.field} to its value from ${day}`,
      },
    );
  }

  /** The Author's lock on cost-affecting settings (X2). */
  async setCostLock(
    chatbotId: string,
    locked: boolean,
    userId: number,
  ): Promise<{ costLocked: boolean }> {
    await this.access.assertCan(
      chatbotId,
      ChatbotCapability.MANAGE_PEOPLE,
      userId,
    );
    await this.dataSource.query(
      `INSERT INTO assistant_copilot_sessions ("chatbotId", "costLocked", "createdBy")
       VALUES ($1, $2, $3)
       ON CONFLICT ("chatbotId") DO UPDATE SET "costLocked" = $2, "updatedAt" = now()`,
      [chatbotId, locked, userId],
    );
    await this.changes.record({
      chatbotId,
      area: ChangeArea.ACCESS,
      origin: ChangeOrigin.FORM,
      actor: ChangeActor.PERSON,
      userId,
      field: 'costLocked',
      label: 'Cost settings lock',
      before: !locked,
      after: locked,
      summary: locked
        ? 'Cost settings locked: only Authors can change them'
        : 'Cost settings unlocked',
    });
    return { costLocked: locked };
  }

  // ── reading ────────────────────────────────────────────────────────────

  private require(name: string): ConfigFieldDef {
    const field = configField(name);
    if (!field) {
      throw new NotFoundException({
        errorCode: 'unknown_field',
        message: `"${name}" isn't a setting of this assistant.`,
      });
    }
    return field;
  }

  private view(
    field: ConfigFieldDef,
    value: unknown,
    live: boolean,
  ): ConfigFieldView {
    return {
      name: field.name,
      label: field.label,
      group: field.group,
      value,
      version: versionOf(value),
      staged: live && isStagedField(field),
      confirm: needsConfirm(field, live),
      role: field.role,
      readOnly: field.readOnly ?? null,
      costRaising: Boolean(field.costRaising),
      affectsAnswers: field.affectsAnswers,
      hint: field.hint ?? null,
    };
  }

  private async session(
    chatbotId: string,
  ): Promise<AssistantCopilotSession | null> {
    return this.dataSource
      .getRepository(AssistantCopilotSession)
      .findOne({ where: { chatbotId } });
  }

  private async homeFields(
    chatbotId: string,
  ): Promise<Record<string, { value: unknown; version: string }>> {
    const view = await this.home.get(chatbotId);
    return view.fields as Record<string, { value: unknown; version: string }>;
  }

  private async userLimits(chatbotId: string): Promise<unknown> {
    try {
      return (await this.ledger.budgetView(chatbotId)).userLimits ?? null;
    } catch {
      return null;
    }
  }

  private async readOne(
    field: ConfigFieldDef,
    ctx: WorkingCopyContext,
  ): Promise<unknown> {
    const homeFields =
      field.source === 'home' ? await this.homeFields(ctx.chatbot.id) : {};
    const userLimits =
      field.source === 'ledger' ? await this.userLimits(ctx.chatbot.id) : null;
    return this.readFrom(field, ctx, homeFields, userLimits);
  }

  private readFrom(
    field: ConfigFieldDef,
    ctx: WorkingCopyContext,
    homeFields: Record<string, { value: unknown; version: string }>,
    userLimits: unknown,
  ): unknown {
    const chatbot = ctx.chatbot as Chatbot;
    switch (field.source) {
      case 'working_copy':
        return (
          (ctx.draft.draftConfig as unknown as Record<string, unknown>)?.[
            field.key
          ] ?? null
        );
      case 'home':
        return homeFields[field.key]?.value ?? null;
      case 'chatbot':
        return (
          (chatbot as unknown as Record<string, unknown>)[field.key] ?? null
        );
      case 'settings':
        return (
          (chatbot.settings as Record<string, unknown> | null)?.[field.key] ??
          null
        );
      case 'ledger':
        return userLimits ?? null;
      case 'pack':
        return (
          chatbot.safetyPack ??
          (ctx.draft.draftConfig as unknown as Record<string, unknown>)
            ?.safetyPackId ??
          null
        );
    }
  }

  // ── writing ────────────────────────────────────────────────────────────

  private async writeTo(
    field: ConfigFieldDef,
    ctx: WorkingCopyContext,
    value: unknown,
    version: string,
    options: ConfigWriteOptions,
    before: unknown,
  ): Promise<void> {
    const chatbotId = ctx.chatbot.id;
    switch (field.source) {
      case 'working_copy':
        await this.workingCopy.editField(
          ctx,
          field.key,
          value,
          versionOf(
            (ctx.draft.draftConfig as unknown as Record<string, unknown>)?.[
              field.key
            ] ?? null,
          ),
          options.actor === ChangeActor.COPILOT
            ? BotDraftActor.COPILOT
            : BotDraftActor.OWNER,
        );
        return;
      case 'home':
        await this.home.saveField(
          chatbotId,
          { field: field.key, value, version },
          { record: false },
        );
        return;
      case 'chatbot':
        await this.chatbots.update(chatbotId, { [field.key]: value } as never);
        return;
      case 'settings': {
        const chatbot = ctx.chatbot as Chatbot;
        await this.settings.updateChatbotSettings(
          chatbot,
          {
            ...((chatbot.settings ?? {}) as Record<string, unknown>),
            [field.key]: value,
          } as never,
          { byOwner: true },
        );
        return;
      }
      case 'ledger':
        await this.ledger.setUserLimits(chatbotId, (value ?? {}) as never);
        return;
      case 'pack':
        await this.home.changePack(chatbotId, {
          pack: String(value ?? ''),
          ...(options.reason ? { reason: options.reason } : {}),
        });
        return;
      default:
        void before;
    }
  }
}

/**
 * The registry's own check of a value before it reaches the owning service, for the columns no
 * service validates on this path (the chatbot update's DTO is bypassed). The owning services
 * validate everything else, as they do for the form.
 */
export function parseValue(field: ConfigFieldDef, value: unknown): unknown {
  const refuse = (message: string) =>
    new BadRequestException({
      errorCode: 'invalid_value',
      message,
      details: { field: field.name },
    });
  switch (field.name) {
    case 'answerMode':
      if (!Object.values(ChatbotAnswerMode).includes(value as never)) {
        throw refuse(
          `How it answers must be one of: ${Object.values(ChatbotAnswerMode).join(', ')}.`,
        );
      }
      return value;
    case 'accessMode':
      if (!Object.values(ChatbotAccessMode).includes(value as never)) {
        throw refuse(
          `Who can chat must be one of: ${Object.values(ChatbotAccessMode).join(', ')}.`,
        );
      }
      return value;
    case 'model': {
      if (value === null) return null;
      const v = value as { provider?: unknown; model?: unknown };
      if (
        !v ||
        typeof v !== 'object' ||
        typeof v.provider !== 'string' ||
        typeof v.model !== 'string'
      ) {
        throw refuse('The model needs a provider and a model name, or null.');
      }
      return {
        provider: v.provider,
        model: v.model,
        temperature:
          typeof (v as { temperature?: unknown }).temperature === 'number'
            ? (v as { temperature: number }).temperature
            : null,
      };
    }
    default:
      return value;
  }
}

/** The roles that hold an assistant's copilot (story X2): Owner and Editor. */
export const COPILOT_ROLES = [
  ChatbotMemberRole.OWNER,
  ChatbotMemberRole.EDITOR,
];
