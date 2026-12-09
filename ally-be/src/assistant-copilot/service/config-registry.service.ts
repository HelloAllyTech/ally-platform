import {
  parseSessionScript,
  scriptWithSignOff,
  type SessionScript,
  sessionScriptProblems,
} from '../../chatbot/sessions/session-script';
import { alwaysReadProblem } from '../../chatbot/sessions/always-read';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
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
} from 'src/chatbot/enum/chatbot.enum';
import { can } from 'src/chatbot/access/chatbot-roles';
import { loosensSafetySetting } from 'src/chatbot/safety/safety-settings';
import { loosensPackRules } from 'src/bot-draft/safety-pack/owner-rules';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ChatbotService } from 'src/chatbot/service/chatbot.service';
import { ChatbotSettingsService } from 'src/chatbot/service/chatbot-settings.service';
import { Chatbot } from 'src/chatbot/entity/chatbot.entity';
import { AssistantCopilotSession } from '../entity/assistant-copilot-session.entity';
import { AssistantChangeEvent } from '../entity/assistant-change-event.entity';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';
import {
  availableConfigFields,
  fieldAvailable,
  ConfigFieldDef,
  configField,
  costNoteFor,
  isCostField,
  isOutsideStaged,
  isStagedField,
  needsConfirm,
} from '../config/config-fields';
import {
  ChangeEventService,
  knowledgeUndoable,
  REGROUP_KNOWLEDGE_KIND,
} from './change-event.service';
import { KbBookService } from 'src/knowledge-base/book/kb-book.service';
import { KbBookRegroupService } from 'src/knowledge-base/book/kb-book-regroup.service';

/** One field as the copilot and the form read it. */
export interface ConfigFieldView {
  name: string;
  label: string;
  group: string;
  value: unknown;
  version: string;
  /** Waits for Apply on a live assistant. */
  staged: boolean;
  /**
   * P6: a change to it is waiting to go live, and `value` is that waiting value (outside the
   * working copy; a working-copy field's value is its working value already).
   */
  pending: boolean;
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

/**
 * The click that counts as a person's yes to a confirm-first field (C6; Good Bots phase 1, safety
 * fix 3). Only a person confirms: a write whose actor is the copilot is never confirmed, whatever
 * it passes. Recorded on the change's History row (`detail.confirmedBy`).
 * - `confirm_card`: Confirm on the copilot's confirm card.
 * - `form`: the workspace form's own confirm step.
 * - `undo` / `restore`: Undo or "Restore this version" in the History, on a row that shows the
 *   value it puts back. Set only by this service.
 * - `apply`: Apply in the Waiting panel, on a list that shows each waiting change. Set only by
 *   this service.
 */
export type ConfirmedBy =
  | 'confirm_card'
  | 'form'
  | 'undo'
  | 'restore'
  | 'apply';

/** The confirmations a caller outside the registry may pass to `write`. */
export type CallerConfirmation = Extract<ConfirmedBy, 'confirm_card' | 'form'>;

export interface ConfigWriteOptions {
  actor: ChangeActor;
  origin: ChangeOrigin;
  userId: number;
  /** The version the change was based on; null takes the current value as its base. */
  version?: string | null;
  reason?: string | null;
  copilotMessageId?: string | null;
  /**
   * The person's click that confirms a confirm-first field. Without it (or with the copilot as the
   * actor) such a write throws `ConfirmRequired`.
   */
  confirmedBy?: CallerConfirmation | null;
  /** For an undo or restore: the event this one reverses. */
  undoes?: string | null;
  summary?: string;
  /** SS1: an owner signing off the guided session (only `session`; see `scriptWithSignOff`). */
  signOff?: { by: string; at: string };
}

/** `write`'s options inside the registry, where Undo and Restore confirm as themselves. */
type RegistryWriteOptions = Omit<ConfigWriteOptions, 'confirmedBy'> & {
  confirmedBy?: ConfirmedBy | null;
};

/** COPY: the refusal when someone who isn't an owner would loosen a safety setting. */
export const OWNER_ONLY_LOOSEN_MESSAGE =
  'Only an owner of this good bot can loosen a safety setting.';

/**
 * Whether writing `next` over `current` (the value people get now) loosens a safety setting, which
 * only an owner may do. The same judgement as the settings screen (`loosensSafetySetting`: an
 * adults-only audience, keeping chats longer, waiting longer before "no one is available", letting
 * a flagged chat resume, digesting alerts) and Settings → Safety rules (`loosensPackRules`).
 * Tightening is open to anyone who can build.
 */
export function loosensSafety(
  field: ConfigFieldDef,
  current: unknown,
  next: unknown,
): boolean {
  switch (field.source) {
    case 'settings':
      // Per key, with every default filled on both sides: the other keys never differ.
      return loosensSafetySetting(
        { [field.key]: current } as never,
        { [field.key]: next } as never,
      );
    case 'working_copy':
      return field.key === 'packRules' && loosensPackRules(current, next);
    default:
      return false;
  }
}

/**
 * The owner rule and the confirm rule, decided in one place for every path that changes a field
 * (Good Bots phase 1, safety fix 3): the copilot's write tool, confirm cards, the form, Undo,
 * Restore and template upgrades through `write`, and Apply for each waiting change. A loosening by
 * someone who isn't an owner is refused before any confirm is asked for, so the copilot never shows
 * a card that could not be confirmed.
 */
export function safetyWriteRule(input: {
  field: ConfigFieldDef;
  /** The assistant is live. */
  live: boolean;
  isOwner: boolean;
  /** The value people get now. */
  current: unknown;
  next: unknown;
  actor: ChangeActor;
  confirmedBy?: ConfirmedBy | null;
}): 'owner_only_loosen' | 'confirm_required' | null {
  if (!input.isOwner && loosensSafety(input.field, input.current, input.next)) {
    return 'owner_only_loosen';
  }
  const confirmed =
    input.actor === ChangeActor.PERSON && Boolean(input.confirmedBy);
  if (needsConfirm(input.field, input.live) && !confirmed) {
    return 'confirm_required';
  }
  return null;
}

const ownerOnlyLoosen = (field: ConfigFieldDef) =>
  new ForbiddenException({
    errorCode: 'owner_only_loosen',
    message: OWNER_ONLY_LOOSEN_MESSAGE,
    details: { field: field.name },
  });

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
    private readonly changes: ChangeEventService,
    @Optional() private readonly book?: KbBookService,
    // P9: a reorganise switch is undone from the History through the regroup's own Undo.
    @Optional() private readonly regroup?: KbBookRegroupService,
  ) {}

  fields(): ConfigFieldDef[] {
    // SS1: a field that waits for a platform switch is offered only while it is on.
    return availableConfigFields();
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
    const session = await this.session(chatbotId);
    const waiting = ctx.live
      ? await this.waitingOutside(chatbotId)
      : new Map<string, AssistantChangeEvent>();
    const fields = availableConfigFields().map((field) => {
      const held = waiting.get(field.name);
      const value = held ? held.after : this.readFrom(field, ctx, homeFields);
      return this.view(field, value, ctx.live, Boolean(held));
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
    const held =
      ctx.live && isOutsideStaged(field)
        ? (await this.waitingOutside(chatbotId)).get(field.name)
        : undefined;
    const value = held ? held.after : await this.readOne(field, ctx);
    return { field, value, version: versionOf(value) };
  }

  /**
   * Write one field through its own service and record the change. Refuses: an unknown or
   * read-only field; a field above the caller's role; a cost setting the Author locked, for an
   * Editor; a stale base version; a loosened safety setting, for anyone but an owner; and, without
   * a person's `confirmedBy`, a field that asks first (`safetyWriteRule`).
   */
  async write(
    chatbotId: string,
    name: string,
    value: unknown,
    options: ConfigWriteOptions,
  ): Promise<ConfigWriteResult> {
    return this.writeChecked(chatbotId, name, value, options);
  }

  private async writeChecked(
    chatbotId: string,
    name: string,
    value: unknown,
    options: RegistryWriteOptions,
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
    const liveValue = await this.readOne(field, ctx);
    // P6: on a live assistant an answer setting outside the working copy is held, not written. The
    // form and the copilot see (and edit on top of) the waiting value.
    const outside = ctx.live && isOutsideStaged(field);
    const held = outside
      ? (await this.waitingOutside(chatbotId)).get(field.name)
      : undefined;
    const before = held ? held.after : liveValue;
    const currentVersion = versionOf(before);
    if (options.version && options.version !== currentVersion) {
      throw new ConflictException({
        errorCode: 'stale_field',
        message:
          'This changed while you were editing. Here is what it says now.',
        details: { field: name, value: before, version: currentVersion },
      });
    }
    const parsed = withSessionSignOff(
      field,
      before,
      parseValue(field, value),
      options,
    );
    // Against what people get now: a held change is judged again, the same way, at Apply.
    const rule = safetyWriteRule({
      field,
      live: ctx.live,
      isOwner: isAuthor,
      current: liveValue,
      next: parsed,
      actor: options.actor,
      confirmedBy: options.confirmedBy,
    });
    if (rule === 'owner_only_loosen') throw ownerOnlyLoosen(field);
    if (rule === 'confirm_required') {
      throw new ConfirmRequired(field, before, parsed, ctx.live);
    }
    const confirmedBy =
      needsConfirm(field, ctx.live) && options.confirmedBy
        ? options.confirmedBy
        : null;

    if (outside) {
      return this.hold(chatbotId, field, liveValue, parsed, options);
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
      // Who said yes to a confirm-first field, and by clicking what.
      ...(confirmedBy ? { detail: { confirmedBy } } : {}),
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
    if (event.area === ChangeArea.KNOWLEDGE) {
      return this.undoKnowledge(chatbotId, event, userId);
    }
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
    if (event.state === ChangeState.WAITING) {
      // A change still waiting to go live: Undo takes it out of the waiting list.
      return this.discard(chatbotId, eventId, userId);
    }
    // The person's Undo click confirms a confirm-first field (the row shows the value it puts
    // back), but it is still their write: one that loosens safety is an owner's.
    const result = await this.writeChecked(
      chatbotId,
      event.field,
      event.before,
      {
        actor: ChangeActor.PERSON,
        origin: event.origin,
        userId,
        confirmedBy: 'undo',
        undoes: event.id,
        summary: `Undid: ${event.summary}`,
      },
    );
    await this.changes.markUndone(event.id, result.event.id);
    return result;
  }

  /**
   * Undo a knowledge operation from the History or the toast (P8): the book service reverses the
   * whole operation (its passages, newest first) as a new operation that names what it undid, and
   * every row of the original is marked undone. Knowledge is live at once, so nothing waits.
   */
  private async undoKnowledge(
    chatbotId: string,
    event: AssistantChangeEvent,
    userId: number,
  ): Promise<ConfigWriteResult> {
    await this.access.assertCan(chatbotId, ChatbotCapability.BUILD, userId);
    if (event.undoneBy) {
      throw new ConflictException({
        errorCode: 'already_undone',
        message: 'That change was already undone.',
      });
    }
    const regroup = event.detail?.kind === REGROUP_KNOWLEDGE_KIND;
    // A reorganise switch: its window and "changed since" are the regroup's to judge, so the
    // refusal reads the same as the Reorganise panel's.
    if (
      regroup
        ? !this.regroup || !event.operationId || event.undoes
        : !this.book || !knowledgeUndoable(event)
    ) {
      throw new BadRequestException({
        errorCode: 'not_undoable',
        message: 'That change cannot be undone here.',
      });
    }
    const result = regroup
      ? await this.regroup!.undoByOperation(
          chatbotId,
          event.operationId!,
          userId,
        )
      : await this.book!.undoOperation(chatbotId, userId, event.operationId!, {
          undoes: event.id,
          origin: ChangeOrigin.FORM,
        });
    await this.changes.markOperationUndone(
      chatbotId,
      event.operationId!,
      result.operationId,
    );
    return {
      // The undo's own History rows arrive through the change event; the toast reads this one.
      event: { ...event, summary: `Undid: ${event.summary}` },
      field: event.field ?? 'knowledge',
      label: event.label ?? 'Knowledge',
      before: event.after,
      after: event.before,
      version: '',
      staged: false,
      costNote: null,
      tryIt: false,
    };
  }

  /**
   * Undo a knowledge operation by its id (P8): the copilot's change card knows the operation it
   * made before its History row has arrived. Same rules as Undo from the History.
   */
  async undoKnowledgeOperation(
    chatbotId: string,
    operationId: string,
    userId: number,
  ): Promise<{ operationId: string; undone: number }> {
    await this.access.assertCan(chatbotId, ChatbotCapability.BUILD, userId);
    if (!this.book) {
      throw new BadRequestException({
        errorCode: 'not_undoable',
        message: 'That change cannot be undone here.',
      });
    }
    const row = await this.dataSource
      .getRepository(AssistantChangeEvent)
      .findOne({ where: { chatbotId, operationId } });
    if (row?.undoneBy) {
      throw new ConflictException({
        errorCode: 'already_undone',
        message: 'That change was already undone.',
      });
    }
    if (row?.detail?.kind === REGROUP_KNOWLEDGE_KIND) {
      if (!this.regroup) {
        throw new BadRequestException({
          errorCode: 'not_undoable',
          message: 'That change cannot be undone here.',
        });
      }
      const undone = await this.regroup.undoByOperation(
        chatbotId,
        operationId,
        userId,
      );
      await this.changes.markOperationUndone(
        chatbotId,
        operationId,
        undone.operationId,
      );
      return { operationId: undone.operationId, undone: 1 };
    }
    const result = await this.book.undoOperation(
      chatbotId,
      userId,
      operationId,
      {
        undoes: row?.id ?? null,
        origin: ChangeOrigin.FORM,
      },
    );
    await this.changes.markOperationUndone(
      chatbotId,
      operationId,
      result.operationId,
    );
    return result;
  }

  /**
   * "Restore this version": the value an older change set comes back, as a new change. The
   * person's click confirms a confirm-first field; a restore that loosens safety is an owner's.
   */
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
    return this.writeChecked(
      chatbotId,
      event.field,
      to === 'after' ? event.after : event.before,
      {
        actor: ChangeActor.PERSON,
        origin: ChangeOrigin.FORM,
        userId,
        confirmedBy: 'restore',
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

  // ── waiting to go live (P6) ────────────────────────────────────────────

  /** The newest waiting change per field, for settings held outside the working copy. */
  private async waitingOutside(
    chatbotId: string,
  ): Promise<Map<string, AssistantChangeEvent>> {
    const rows = await this.changes.waiting(chatbotId);
    const out = new Map<string, AssistantChangeEvent>();
    for (const row of rows) {
      const def = row.field ? configField(row.field) : null;
      if (def && isOutsideStaged(def) && !out.has(def.name)) {
        out.set(def.name, row);
      }
    }
    return out;
  }

  /**
   * Hold a change to an answer setting outside the working copy until Apply. The History row
   * keeps the live value as its before, so the Waiting panel shows live → waiting; an earlier
   * waiting change to the same field is superseded (discarded).
   */
  private async hold(
    chatbotId: string,
    field: ConfigFieldDef,
    liveValue: unknown,
    value: unknown,
    options: RegistryWriteOptions,
  ): Promise<ConfigWriteResult> {
    const earlier = (await this.changes.waiting(chatbotId))
      .filter((row) => row.field === field.name)
      .map((row) => row.id);
    await this.changes.setState(earlier, ChangeState.DISCARDED);
    const costNote = costNoteFor(field, liveValue, value);
    const event = await this.changes.record({
      chatbotId,
      area: ChangeArea.SETTING,
      origin: options.origin,
      actor: options.actor,
      userId: options.userId,
      field: field.name,
      label: field.label,
      before: liveValue,
      after: value,
      summary: options.summary ?? `${field.label} changed, waiting to go live`,
      reason: options.reason ?? null,
      costNote,
      state: ChangeState.WAITING,
      undoes: options.undoes ?? null,
      copilotMessageId: options.copilotMessageId ?? null,
      detail: { held: 'outside_working_copy' },
    });
    return {
      event,
      field: field.name,
      label: field.label,
      before: liveValue,
      after: value,
      version: versionOf(value),
      staged: true,
      costNote,
      tryIt: field.affectsAnswers,
    };
  }

  /**
   * "Discard" in the Waiting panel (C7), and Undo of a change still waiting: the change never
   * goes live. A held setting is simply dropped; a working-copy field gets its live value back.
   * Recorded as its own History line that says what it discarded.
   */
  async discard(
    chatbotId: string,
    eventId: string,
    userId: number,
  ): Promise<ConfigWriteResult> {
    await this.access.assertCan(chatbotId, ChatbotCapability.BUILD, userId);
    const event = await this.changes.get(chatbotId, eventId);
    const field = event.field ? configField(event.field) : null;
    if (
      !field ||
      event.area !== ChangeArea.SETTING ||
      event.state !== ChangeState.WAITING
    ) {
      throw new BadRequestException({
        errorCode: 'not_waiting',
        message: 'That change is not waiting to go live.',
      });
    }
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    let liveValue: unknown = event.before;
    if (isStagedField(field)) {
      const pending = await this.workingCopy.pending(ctx);
      const change = pending.changes.find((c) => c.field === field.key);
      if (change) {
        liveValue = change.live;
        const working = (
          ctx.draft.draftConfig as unknown as Record<string, unknown>
        )?.[field.key];
        await this.workingCopy.editField(
          ctx,
          field.key,
          change.live,
          versionOf(working ?? null),
          BotDraftActor.OWNER,
          { record: false },
        );
      }
    } else if (!isOutsideStaged(field)) {
      throw new BadRequestException({
        errorCode: 'not_waiting',
        message: 'That change is not waiting to go live.',
      });
    }
    const siblings = (await this.changes.waiting(chatbotId))
      .filter((row) => row.field === field.name)
      .map((row) => row.id);
    await this.changes.setState(
      [...new Set([event.id, ...siblings])],
      ChangeState.DISCARDED,
    );
    const record = await this.changes.record({
      chatbotId,
      area: ChangeArea.SETTING,
      origin: ChangeOrigin.FORM,
      actor: ChangeActor.PERSON,
      userId,
      field: field.name,
      label: field.label,
      before: event.after,
      after: liveValue,
      summary: `Discarded: ${event.summary}`,
      state: ChangeState.DISCARDED,
      undoes: event.id,
    });
    await this.changes.markUndone(event.id, record.id);
    return {
      event: record,
      field: field.name,
      label: field.label,
      before: event.after,
      after: liveValue,
      version: versionOf(liveValue),
      staged: false,
      costNote: null,
      tryIt: false,
    };
  }

  /**
   * "Apply all" in the Waiting panel (C7, G4): the working copy's staged fields through its own
   * Apply (its safety check and credits rule unchanged, failing closed), then each held setting
   * through the service that owns it. `ids` narrows it to some waiting changes.
   */
  async applyWaiting(
    chatbotId: string,
    userId: number,
    ids?: string[],
  ): Promise<{
    applied: string[];
    notApplied: { field: string; errorCode: string }[];
    warnings: { field: string; message: string }[];
  }> {
    const { roles } = await this.access.assertCan(
      chatbotId,
      ChatbotCapability.BUILD,
      userId,
    );
    const isAuthor = can(roles, ChatbotCapability.MANAGE_PEOPLE);
    const rows = (await this.changes.waiting(chatbotId)).filter(
      (row) => !ids?.length || ids.includes(row.id),
    );
    const applied: string[] = [];
    const notApplied: { field: string; errorCode: string }[] = [];
    let warnings: { field: string; message: string }[] = [];

    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const staged = [
      ...new Map(
        rows
          .map((row) => (row.field ? configField(row.field) : null))
          .filter((def): def is ConfigFieldDef => !!def && isStagedField(def))
          .map((def) => [def.key, def] as const),
      ).values(),
    ];
    // Good Bots phase 1: a waiting change reaches people only if the person pressing Apply could
    // have made it. A loosening (an owner's rule change, say) stays waiting for an owner.
    const pending =
      staged.length && ctx.live && !isAuthor
        ? await this.workingCopy.pending(ctx)
        : null;
    const workingFields: string[] = [];
    for (const def of staged) {
      const change = pending?.changes.find((c) => c.field === def.key);
      const rule = change
        ? safetyWriteRule({
            field: def,
            live: ctx.live,
            isOwner: isAuthor,
            current: change.live,
            next: change.working,
            actor: ChangeActor.PERSON,
            confirmedBy: 'apply',
          })
        : null;
      if (rule) notApplied.push({ field: def.key, errorCode: rule });
      else workingFields.push(def.key);
    }
    // Never an empty list: the working copy's Apply reads that as "everything".
    if (workingFields.length && ctx.live) {
      // Reading what is pending brings the working copy in step with the live row: read it again.
      const applyCtx = pending
        ? await this.workingCopy.forChatbot(chatbotId)
        : ctx;
      const result = await this.workingCopy.apply(applyCtx, workingFields);
      applied.push(...result.applied);
      notApplied.push(...result.notApplied);
      warnings = result.warnings;
    }

    const held = new Map<string, AssistantChangeEvent>();
    for (const row of rows) {
      const def = row.field ? configField(row.field) : null;
      if (def && isOutsideStaged(def) && !held.has(def.name)) {
        held.set(def.name, row);
      }
    }
    const locked = held.size
      ? Boolean((await this.session(chatbotId))?.costLocked)
      : false;
    for (const [name, row] of held) {
      const field = configField(name)!;
      if (field.role === 'author' && !isAuthor) {
        notApplied.push({ field: name, errorCode: 'author_only' });
        continue;
      }
      if (isCostField(field) && locked && !isAuthor) {
        notApplied.push({ field: name, errorCode: 'cost_locked' });
        continue;
      }
      const fresh = await this.workingCopy.forChatbot(chatbotId);
      const current = await this.readOne(field, fresh);
      // A held change is a snapshot over the live value it saw. If the live value moved since
      // (the legacy home form saves straight to it), applying would silently overwrite that save:
      // refuse this one and let the person choose (Discard, or change it again).
      if (versionOf(current) !== versionOf(row.before ?? null)) {
        notApplied.push({ field: name, errorCode: 'changed_since' });
        continue;
      }
      const next = parseValue(field, row.after);
      // The same rules as any write, for the person pressing Apply (Good Bots phase 1).
      const rule = safetyWriteRule({
        field,
        live: fresh.live,
        isOwner: isAuthor,
        current,
        next,
        actor: ChangeActor.PERSON,
        confirmedBy: 'apply',
      });
      if (rule) {
        notApplied.push({ field: name, errorCode: rule });
        continue;
      }
      await this.writeTo(
        field,
        fresh,
        next,
        versionOf(current),
        { actor: ChangeActor.PERSON, origin: ChangeOrigin.FORM, userId },
        current,
      );
      const same = (await this.changes.waiting(chatbotId))
        .filter((r) => r.field === name)
        .map((r) => r.id);
      await this.changes.setState(
        [...new Set([row.id, ...same])],
        ChangeState.APPLIED,
      );
      applied.push(name);
    }
    return { applied, notApplied, warnings };
  }

  /**
   * Held changes whose live value moved after they were held (P8): event id → the live value now.
   * The Waiting panel shows these as a conflict instead of applying over the newer save.
   */
  async heldChangedSince(chatbotId: string): Promise<Map<string, unknown>> {
    const out = new Map<string, unknown>();
    const held = await this.waitingOutside(chatbotId);
    if (!held.size) return out;
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    if (!ctx.live) return out;
    for (const [name, row] of held) {
      const field = configField(name);
      if (!field) continue;
      const current = await this.readOne(field, ctx);
      if (versionOf(current) !== versionOf(row.before ?? null)) {
        out.set(row.id, current);
      }
    }
    return out;
  }

  // ── reading ────────────────────────────────────────────────────────────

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

  private view(
    field: ConfigFieldDef,
    value: unknown,
    live: boolean,
    pending = false,
  ): ConfigFieldView {
    return {
      name: field.name,
      label: field.label,
      group: field.group,
      value,
      version: versionOf(value),
      staged: live && (isStagedField(field) || isOutsideStaged(field)),
      pending,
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

  private async readOne(
    field: ConfigFieldDef,
    ctx: WorkingCopyContext,
  ): Promise<unknown> {
    const homeFields =
      field.source === 'home' ? await this.homeFields(ctx.chatbot.id) : {};
    return this.readFrom(field, ctx, homeFields);
  }

  private readFrom(
    field: ConfigFieldDef,
    ctx: WorkingCopyContext,
    homeFields: Record<string, { value: unknown; version: string }>,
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
    options: RegistryWriteOptions,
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
/** SS1: a session script's sign-off is the server's to give and keep, never the caller's. */
function withSessionSignOff(
  field: ConfigFieldDef,
  before: unknown,
  parsed: unknown,
  options: RegistryWriteOptions,
): unknown {
  if (field.name !== 'session' || !parsed) return parsed;
  return scriptWithSignOff(before, parsed as SessionScript, {
    signOff: options.signOff,
    trusted: Boolean(options.undoes),
  });
}

export function parseValue(field: ConfigFieldDef, value: unknown): unknown {
  const refuse = (message: string) =>
    new BadRequestException({
      errorCode: 'invalid_value',
      message,
      details: { field: field.name },
    });
  switch (field.name) {
    // SS1: a session script is saved only without problems; the copilot reads them back.
    case 'session': {
      if (value === null) return null;
      const problems = sessionScriptProblems(value);
      if (problems.length) {
        throw new BadRequestException({
          errorCode: 'invalid_value',
          message: problems[0].message,
          details: { field: field.name, problems },
        });
      }
      return parseSessionScript(value);
    }
    case 'alwaysRead': {
      if (value === null) return null;
      const problem = alwaysReadProblem(value);
      if (problem) throw refuse(problem);
      return value;
    }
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
