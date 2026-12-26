import {
  forcedRunMode,
  isRunMode,
  saferMode,
} from '../../chatbot/run-mode/run-mode';
import { helpersEnabled } from 'src/shelf/shelf-switch';
import { capRefusal } from '../../billing/service/wallet.service';
import { replyStyleProblem } from '../../chatbot/reply-style/reply-style';
import {
  normaliseRiskLadder,
  riskLadderProblem,
  riskLadderRefusal,
} from '../../chatbot/risk-ladder/risk-ladder';
import {
  ageCheckConflict,
  ageCheckProblem,
  storedAgeCheck,
} from '../../chatbot/age-check/age-check';
import { feedbackProblem } from '../../chatbot/feedback/feedback-asks';
import {
  followUpsProblem,
  unsendableCheckInProblem,
} from '../../chatbot/follow-ups/follow-ups';
import { FACT_CORRECTION_KIND } from './change-event.service';
import {
  ExactAnswersInvalid,
  parseExactAnswers,
} from '../../chatbot/exact-answers/exact-answer';
import {
  parseSessionScript,
  scriptWithSignOff,
  type SessionScript,
  sessionScriptProblems,
} from '../../chatbot/sessions/session-script';
import {
  parseSessionLibrary,
  SessionLibraryInvalid,
} from '../../chatbot/sessions/session-library';
import { alwaysReadProblem } from '../../chatbot/sessions/always-read';
import { newPracticeBriefs } from '../../chatbot/sessions/session-practice';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModuleRef } from '@nestjs/core';
import { patchRecipe } from '../../llm/router/recipe/recipe-patch';
import { RecipeViewService } from '../../llm/router/recipe/recipe-view.service';
import {
  BotWalletFieldsService,
  MONEY_FIELD_KEYS,
  WalletFieldKey,
  usdOrNull,
} from '../../billing/service/bot-wallet-fields.service';
import { walletEnabled } from '../../billing/service/spend-caps';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AssistantHomeService } from 'src/bot-draft/home/assistant-home.service';
import { versionOf } from 'src/bot-draft/home/home-fields';
import {
  WorkingCopyContext,
  WorkingCopyService,
} from 'src/bot-draft/working-copy/working-copy.service';
import { BotDraftActor } from 'src/bot-draft/enum/bot-draft.enum';
import {
  JUDGED_OWNER_TEXT_FIELDS,
  PRACTICE_BRIEFS_FIELD,
  SAFETY_APPLY_CHECK,
  SafetyApplyCheck,
  SafetyApplyChange,
} from 'src/bot-draft/working-copy/safety-apply-check';
import {
  practiceStepEnabled,
  SWITCHES,
  switchOn,
} from 'src/chatbot/safety/switches';
import {
  ChatbotAccessMode,
  ChatbotAnswerMode,
  ChatbotCapability,
  ChatbotStatus,
} from 'src/chatbot/enum/chatbot.enum';
import { can } from 'src/chatbot/access/chatbot-roles';
import type { ChatbotAccess } from 'src/chatbot/service/chatbot-access.service';
import { AI_COSTS_CREATOR_ONLY } from '../../billing/constants/wallet.copy';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ChatbotService } from 'src/chatbot/service/chatbot.service';
import {
  ChatbotSettingsService,
  changesAdminOnlySetting,
} from 'src/chatbot/service/chatbot-settings.service';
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
  CONFIG_FIELDS,
  fieldAvailable,
  ConfigFieldDef,
  configField,
  costNoteFor,
  isCostField,
  isOutsideStaged,
  isStagedField,
  labelNow,
  needsConfirm,
  retiredInto,
  retiredMessage,
} from '../config/config-fields';
import {
  familyOf,
  isCustomPart,
  leverCostNote,
  type LeverFormPart,
  type LeverMerge,
  type MergeContext,
  mergeFor,
  type PartValues,
  RUN_MODE_LABELS,
  SET_BY_ALLY,
  setByAlly,
} from '../config/lever-merges';
import type { RetrievalSettings } from '../config/lever-presets';
import {
  leverGroupOf,
  leverGroupViews,
  type LeverGroupView,
} from '../levers/lever-groups';
import type { LeverGroup } from '../levers/lever.types';
import {
  CallerConfirmation,
  ConfirmedBy,
  ownerOnlyLoosen,
  safetyWriteRule,
} from '../config/safety-write-rule';
import {
  ChangeEventService,
  knowledgeUndoable,
  REGROUP_KNOWLEDGE_KIND,
} from './change-event.service';
import {
  addedIds,
  KbBookService,
  type BookChangeOptions,
} from 'src/knowledge-base/book/kb-book.service';
import { SOURCES_FIELD } from 'src/bot-draft/working-copy/staged-fields';
import { KbBookRegroupService } from 'src/knowledge-base/book/kb-book-regroup.service';
import { PurposeId, purposeOf } from 'src/bot-draft/enum/bot-draft.enum';
import { sessionsEnabled } from 'src/chatbot/safety/switches';
import {
  measureChoices,
  measureFitProblem,
  measureOptionsFor,
  type MeasureOptions,
  measureValueProblem,
  storedMeasure,
  SUCCESS_MEASURE_FIELD,
} from 'src/bot-draft/scorecard/success-measure';
import { composeSummary, withoutState } from '../history/change-sentence';
import { UNNAMED_ORG, withOrgName } from '../../bot-draft/name-placeholders';

/** The History's words for a write: the caller's own headline or prefix, and the bot's state. */
function historyWords(
  options: RegistryWriteOptions,
  botLive: boolean,
): {
  summary: string | null;
  prefix: 'undo' | 'restore' | null;
  restoredFrom: Date | string | null;
  botLive: boolean;
} {
  return {
    summary: options.summary ?? null,
    prefix: options.prefix ?? null,
    restoredFrom: options.restoredFrom ?? null,
    botLive,
  };
}

/** One field as the copilot and the form read it. */
export interface ConfigFieldView {
  name: string;
  label: string;
  /**
   * The registry's own group (personality, answering, …), kept for an admin that predates
   * `leverGroup`.
   */
  group: string;
  /**
   * Good Bots phase 2: the lever catalogue group the form shows it in, read from the lever that owns
   * it (`levers/lever-groups.ts`).
   */
  leverGroup: LeverGroup;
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
  /**
   * FIX-14DEC 6 (UI11): only Ally changes it (not another screen), so the owner's form leaves it
   * out instead of showing a locked field with "Only Ally can change…". Absent means false.
   */
  allyOnly?: boolean;
  /** OX1 D6: a person may change it; the copilot never does. */
  copilotNever: string | null;
  costRaising: boolean;
  affectsAnswers: boolean;
  hint: string | null;
  /**
   * Good Bots phase 1: a lever merged from several fields, part by part as the form edits it
   * (`config/lever-merges.ts`); null for a field with one value.
   */
  form: readonly LeverFormPart[] | null;
  /**
   * Good Bots phase 2: nothing is set, so this value is used, for the reason given (the success
   * measure's suggestion). Absent or null for every other field, and once one is set.
   */
  suggested?: { value: string; why: string } | null;
}

/**
 * FX15 N10: the purposes a bot can be given, as the form's choice. A guided session is offered only
 * while sessions are on, and a bot that already runs one keeps it
 * (`assertSessionPurposeAllowed`).
 */
export function purposeChoices(current: unknown): string {
  return Object.values(PurposeId)
    .filter(
      (p) => p !== PurposeId.SESSION || current === p || sessionsEnabled(),
    )
    .join(' | ');
}

export interface ConfigSnapshot {
  chatbotId: string;
  live: boolean;
  costLocked: boolean;
  /** The caller may change Author-only fields. */
  isAuthor: boolean;
  /** Good Bots phase 2: the eight groups the form shows, in order, each with its question. */
  groups: LeverGroupView[];
  fields: ConfigFieldView[];
  /**
   * Good Bots phase 5: whether a guided session may have a practice step on this platform
   * (`practiceStepEnabled`: its own switch and the output screen's). Read-only: the step editor
   * offers the practice kind only while it is true; saves check it again on their own.
   */
  practiceSteps: boolean;
  /**
   * FX15 N10: what `{name}` in a guided session reads as to a person, from the bot's name as it
   * will be ("the organisation" while it has none), as `SessionService` fills it when sending. The
   * step editor's preview shows this, never "{name}".
   */
  orgName: string;
}

export {
  type CallerConfirmation,
  loosensSafety,
  safetyWriteRule,
} from '../config/safety-write-rule';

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
  /**
   * A headline of the caller's own for the History ("Guided session: upgraded to …"). Left out,
   * the History says the change in words (`history/change-sentence.ts`).
   */
  summary?: string;
  /** Good Bots phase 2: a template upgrade made it (the History says so). */
  via?: 'template_upgrade';
  /** SS1: an owner signing off the guided session (only `session`; see `scriptWithSignOff`). */
  signOff?: { by: string; at: string };
  /**
   * The onboarding interview: the copilot is writing down the author's own answer to the question
   * it just asked, so it isn't a proposal and needs no change card (OX1 kept `change_setting` for
   * the interview, whose screen has no cards). A field that needs a confirm still asks for one.
   */
  authorAnswered?: boolean;
}

/** `write`'s options inside the registry, where Undo and Restore confirm as themselves. */
/**
 * MESH3: each part's model is the bot's creator's to set, on every path (the form, the copilot's
 * card, Undo, Discard). Checked and cleaned the way the AI and cost block's own route does it;
 * the safety models are Ally's and never written here.
 */
function recipeForCreator(
  chatbot: Chatbot,
  userId: number,
  value: unknown,
  /**
   * FX17 F3 (T16-1): the copilot names only the parts it changes, applied onto this (the staged
   * value) by `patchRecipe`, the part screen's own Save; never a whole recipe it composed.
   */
  patchOnto?: { value: unknown },
): unknown {
  if (
    chatbot.createdBy == null ||
    Number(chatbot.createdBy) !== Number(userId)
  ) {
    throw new ForbiddenException({
      errorCode: 'only_creator',
      message: 'Only the person who made this bot can change this.',
    });
  }
  // AF2 step 4: helpers are added or taken away only while the helpers switch is on, as the AI
  // and cost block's own route refuses.
  if (
    patchOnto &&
    value &&
    typeof value === 'object' &&
    (value as { helpers?: unknown }).helpers !== undefined &&
    !helpersEnabled()
  ) {
    throw new BadRequestException({
      errorCode: 'helpers_off',
      message: 'Helpers aren’t available yet.',
    });
  }
  try {
    return patchOnto
      ? patchRecipe(patchOnto.value, value)
      : RecipeViewService.builderValue(value);
  } catch (error) {
    const code = (error as HttpException)?.getResponse?.() as
      | { errorCode?: string }
      | undefined;
    if (code?.errorCode === 'safety_locked') {
      throw new ForbiddenException({
        errorCode: 'safety_locked',
        message:
          "I can't change the safety models. Only Ally can, to keep people safe.",
      });
    }
    throw error;
  }
}

/** The working copy's own creator guard, once `recipeForCreator`'s check (or Discard's) passed. */
function recipeCreatorChecked(
  ctx: WorkingCopyContext,
  field: ConfigFieldDef,
  userId: number,
): { creatorChecked?: true } {
  if (field.key !== 'recipe') return {};
  const creator = (ctx.chatbot as Chatbot).createdBy;
  if (creator == null || Number(creator) !== Number(userId)) {
    throw new ForbiddenException({
      errorCode: 'only_creator',
      message: 'Only the person who made this bot can change this.',
    });
  }
  return { creatorChecked: true };
}

type RegistryWriteOptions = Omit<ConfigWriteOptions, 'confirmedBy'> & {
  confirmedBy?: ConfirmedBy | null;
  /** Undo and Restore: how the History row starts ("Undid: …", "Restored from 1 Dec 2026: …"). */
  prefix?: 'undo' | 'restore';
  /** Restore: when the version it brings back was made. */
  restoredFrom?: Date | string;
  /** Undo, Restore: the History may write a retired field's part, as itself. */
  history?: boolean;
  /** Good Bots phase 2, a batch card: every row it records shares this id (one Undo). */
  operationId?: string | null;
  /** A batch card's first pass: run every check, then stop before writing (`PartChecked`). */
  checkOnly?: boolean;
  /** A batch card's second pass: the owner-text check already ran once over every part. */
  textChecked?: boolean;
};

/** One part of a batch card as its checks saw it: the field, what people have, what it becomes. */
export interface CheckedPart {
  field: ConfigFieldDef;
  before: unknown;
  after: unknown;
}

/**
 * Thrown by a write in `checkOnly` mode where it would start writing: every check passed. Carries
 * what each part would change, so the batch can run the owner-text check once over all of them.
 */
class PartChecked extends Error {
  constructor(readonly parts: CheckedPart[]) {
    super('checked');
  }
}

/** COPY: needs approval. A batch card refused: nothing was written, and which part, and why. */
export const batchRefusedMessage = (label: string, reason: string) =>
  `Nothing was changed. ${label}: ${reason}`;

/** One part a lever write, an Undo or a Restore changes: a registry field and its stored value. */
interface PartWrite {
  field: ConfigFieldDef;
  value: unknown;
  /** The History row this part reverses (Undo). */
  undoes?: string | null;
}

/** A lever's family read once: each field's value (held or live), its live value, what is held. */
interface FamilyState {
  values: PartValues;
  live: PartValues;
  held: Map<string, AssistantChangeEvent>;
  ctx: MergeContext;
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
  /**
   * Good Bots phase 1: every History row the change recorded, one per part it changed, in order
   * (`event` is the lever's own part when it changed, else the first).
   */
  events?: AssistantChangeEvent[];
}

/** A write the person must confirm first (C6). The copilot turns it into a confirm card. */
export class ConfirmRequired extends HttpException {
  constructor(
    readonly field: ConfigFieldDef,
    readonly before: unknown,
    readonly after: unknown,
    readonly live: boolean,
    /** OX1: a change card (Approve · Edit · Cancel) or a confirm card (F1–F11). */
    readonly kind: 'change' | 'confirm' = 'confirm',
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
    // Good Bots phase 2: Apply's owner-text check, run on every change the copilot proposed.
    @Optional()
    @Inject(SAFETY_APPLY_CHECK)
    private readonly ownerTextCheck?: SafetyApplyCheck,
    @Optional() private readonly config?: ConfigService,
    // MESH2: the `wallet` fields (AI and costs), looked up lazily (billing imports the copilot's
    // neighbours, so a constructor import would be a cycle).
    @Optional() private readonly moduleRef?: ModuleRef,
  ) {}

  private walletFields(): BotWalletFieldsService | null {
    if (!walletEnabled()) return null;
    try {
      return (
        this.moduleRef?.get(BotWalletFieldsService, { strict: false }) ?? null
      );
    } catch {
      return null;
    }
  }

  /**
   * MESH2: the source values plus the `wallet` fields, under `wallet:<key>`. With a viewer, the
   * limits' amounts are kept only for the bot's creator (only CR4's money people see money).
   */
  private async withWallet(
    chatbotId: string,
    fields: Record<string, { value: unknown; version: string }>,
    viewer?: number,
  ): Promise<Record<string, { value: unknown; version: string }>> {
    const wallet = this.walletFields();
    if (!wallet) return fields;
    const values = await wallet.values(chatbotId);
    const hideMoney =
      viewer !== undefined && !(await wallet.isCreator(chatbotId, viewer));
    const out = { ...fields };
    for (const [key, value] of Object.entries(values)) {
      const shown =
        hideMoney && MONEY_FIELD_KEYS.includes(key as WalletFieldKey)
          ? null
          : value;
      out[`wallet:${key}`] = { value: shown, version: versionOf(shown) };
    }
    return out;
  }

  fields(): ConfigFieldDef[] {
    // SS1: a field that waits for a platform switch is offered only while it is on.
    return availableConfigFields();
  }

  /** OX1 set_status (D8): the good bot's status, read with the build capability. */
  async status(chatbotId: string, userId: number): Promise<ChatbotStatus> {
    const { chatbot } = await this.access.assertCan(
      chatbotId,
      ChatbotCapability.BUILD,
      userId,
    );
    return chatbot.status;
  }

  /**
   * Pause or resume from a confirmed card: the screen's own switch (Editor, the go-live checks
   * on resume, its History "activity" row), never a first go-live.
   */
  async setStatus(
    chatbotId: string,
    status: ChatbotStatus.LIVE | ChatbotStatus.PAUSED,
    userId: number,
  ) {
    const { chatbot } = await this.access.assertCan(
      chatbotId,
      ChatbotCapability.BUILD,
      userId,
    );
    if (
      status === ChatbotStatus.LIVE &&
      chatbot.status === ChatbotStatus.DRAFT
    ) {
      throw new ForbiddenException({
        errorCode: 'first_go_live',
        message: 'Going live the first time is done from the go-live steps.',
      });
    }
    return this.chatbots.setStatus(chatbotId, status);
  }

  /** Every field's value and version. Needs the build capability. */
  async snapshot(chatbotId: string, userId: number): Promise<ConfigSnapshot> {
    const { roles } = await this.access.assertCan(
      chatbotId,
      ChatbotCapability.BUILD,
      userId,
    );
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const homeFields = await this.withWallet(
      chatbotId,
      await this.homeFields(chatbotId),
      userId,
    );
    const session = await this.session(chatbotId);
    const waiting = ctx.live
      ? await this.waitingOutside(chatbotId)
      : new Map<string, AssistantChangeEvent>();
    const fields: ConfigFieldView[] = [];
    for (const field of availableConfigFields()) {
      // Good Bots phase 1: a merged lever is read from every field behind it.
      const merge = mergeFor(field.name);
      if (merge) {
        const state = await this.familyState(merge, ctx, homeFields, waiting);
        fields.push(this.leverView(field, merge, state, ctx.live));
        continue;
      }
      const held = waiting.get(field.name);
      const value = held ? held.after : this.readFrom(field, ctx, homeFields);
      const view = this.view(field, value, ctx.live, Boolean(held));
      // FX15 N10: "What it is for" showed "session" in a text box. It is a choice, shown in words.
      if (field.name === 'purpose') view.hint = purposeChoices(value);
      // Good Bots phase 2: the success measure's choices and suggestion are this bot's own.
      fields.push(
        field.name === SUCCESS_MEASURE_FIELD
          ? await this.measureView(view, ctx)
          : view,
      );
    }
    return {
      chatbotId,
      live: ctx.live,
      costLocked: Boolean(session?.costLocked),
      isAuthor: can(roles, ChatbotCapability.MANAGE_PEOPLE),
      groups: leverGroupViews(),
      fields,
      practiceSteps: practiceStepEnabled(),
      orgName: withOrgName(
        '{name}',
        String(ctx.draft.draftConfig.name ?? '') || ctx.chatbot?.name,
        UNNAMED_ORG,
      ),
    };
  }

  /**
   * Good Bots phase 3: every field's own value as the bot would be after Apply (a change waiting
   * for Apply counts), a merged lever's parts by their own names. For the mistakes checklist, which
   * reads parts, not levers. No access check: the caller has made one. `as: 'live'` reads what
   * customers get now instead, so an Apply can be checked for what it would add.
   */
  async partValues(
    chatbotId: string,
    options: { as: 'after_apply' | 'live' } = { as: 'after_apply' },
  ): Promise<Record<string, unknown>> {
    const peek = await this.workingCopy.peek(chatbotId);
    if (!peek) return {};
    const homeFields = await this.withWallet(
      peek.chatbot.id,
      await this.home.fieldsOf(peek.chatbot),
    );
    const asLive = options.as === 'live' && peek.live;
    const waiting =
      peek.live && !asLive
        ? await this.waitingOutside(chatbotId)
        : new Map<string, AssistantChangeEvent>();
    // What customers get now (or a bot with no working copy yet): the live chatbot's own values.
    const live =
      asLive || !peek.draft
        ? ((await this.workingCopy.liveValues(
            peek.chatbot,
            peek.draft,
          )) as Record<string, unknown>)
        : null;
    const ctx = {
      chatbot: peek.chatbot,
      draft: peek.draft,
      live: peek.live,
    } as WorkingCopyContext;
    const out: Record<string, unknown> = {};
    for (const field of CONFIG_FIELDS) {
      const held = waiting.get(field.name);
      out[field.name] = held
        ? held.after
        : live && field.source === 'working_copy'
          ? (live[field.key] ?? null)
          : this.readFrom(field, ctx, homeFields);
    }
    return out;
  }

  /**
   * Whether the bot has gone live: its changes then wait in the working copy for Publish. The
   * Copilot's "save at once" applies only while this is false (25 Dec, build in minutes).
   */
  async isLive(chatbotId: string): Promise<boolean> {
    return (await this.workingCopy.forChatbot(chatbotId)).live;
  }

  /** One field's current value and version. */
  async read(
    chatbotId: string,
    name: string,
  ): Promise<{ field: ConfigFieldDef; value: unknown; version: string }> {
    const field = this.require(name, true);
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const merge = mergeFor(field.name);
    if (merge) {
      const state = await this.familyState(merge, ctx);
      const value = merge.compose(state.values, state.ctx);
      return { field, value, version: versionOf(value) };
    }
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
   *
   * Good Bots phase 1: a merged lever's value is split into the parts it changes, each checked and
   * written as itself (`writeParts`). A retired field is refused, naming the lever it moved to.
   */
  async write(
    chatbotId: string,
    name: string,
    value: unknown,
    options: ConfigWriteOptions,
  ): Promise<ConfigWriteResult> {
    return this.writeAny(chatbotId, name, value, options);
  }

  /** `write`, with the registry's own options (a batch card's two passes). */
  private async writeAny(
    chatbotId: string,
    name: string,
    value: unknown,
    options: RegistryWriteOptions,
  ): Promise<ConfigWriteResult> {
    const field = configField(name);
    if (field?.retired) {
      await this.access.assertCan(
        chatbotId,
        ChatbotCapability.BUILD,
        options.userId,
      );
      throw new BadRequestException({
        errorCode: 'retired_field',
        message: retiredMessage(field),
        details: { field: name, movedTo: retiredInto(field)?.name ?? null },
      });
    }
    const merge = field && fieldAvailable(field) ? mergeFor(field.name) : null;
    if (field && merge) {
      return this.writeLever(chatbotId, field, merge, value, options);
    }
    return this.writeChecked(chatbotId, name, value, options);
  }

  /**
   * Good Bots phase 2: the copilot's batch card (`propose_changes`), approved. Every part runs the
   * whole check order a write of that field alone runs (access, role, cost lock, stale version,
   * copilot-never, the Author rule, the owner rule for loosening safety, the confirm rule), first
   * for every part without writing anything; then Apply's owner-text check once over all the text
   * parts; then each part is written, each checked again as it is written.
   *
   * All or nothing, like Apply's `lever_held`: one refused part refuses the whole card, naming the
   * part and the reason, and nothing is written (422 `batch_part_refused`; the owner-text check's
   * own 422 / 503 as they are). A part its own service refuses while writing puts back the parts
   * already written, through Undo. Every row it records shares one `operationId`, so one Undo
   * covers the card.
   */
  async writeBatch(
    chatbotId: string,
    parts: { field: string; value: unknown }[],
    options: ConfigWriteOptions,
  ): Promise<{ operationId: string; results: ConfigWriteResult[] }> {
    const targets = parts.map((part) =>
      this.leverWrite(part.field, part.value),
    );
    if (!targets.length) {
      throw new BadRequestException({
        errorCode: 'nothing_to_change',
        message: 'There is nothing on this card to change.',
      });
    }
    const checked: CheckedPart[] = [];
    for (const target of targets) {
      try {
        await this.writeAny(chatbotId, target.field, target.value, {
          ...options,
          checkOnly: true,
        });
      } catch (error) {
        if (error instanceof PartChecked) {
          checked.push(...error.parts);
          continue;
        }
        throw batchRefusal(error, target.field);
      }
    }
    await this.assertCopilotTextSafe(
      await this.workingCopy.forChatbot(chatbotId),
      checked,
      options,
    );
    const operationId = randomUUID();
    const results: ConfigWriteResult[] = [];
    try {
      for (const target of targets) {
        results.push(
          await this.writeAny(chatbotId, target.field, target.value, {
            ...options,
            operationId,
            textChecked: true,
          }),
        );
      }
    } catch (error) {
      for (const result of [...results].reverse()) {
        await this.undo(chatbotId, result.event.id, options.userId, {
          one: true,
        }).catch(() => undefined);
      }
      throw batchRefusal(error, targets[results.length].field);
    }
    return { operationId, results };
  }

  /**
   * Good Bots phase 2: text the copilot proposed (instructions, tone, the name it uses, the
   * "can't answer" wording, the owner's rules and notes) gets Apply's owner-text check when the
   * person approves its card, before anything is written, even to the working copy. Before this
   * it was checked only at Apply on a live bot, so a draft could carry it to go-live unchecked.
   * Fails closed like Apply: refused is 422 `safety_conflict`, not checked is 503
   * `check_unavailable`, and either way nothing is written and the card stays open. The person's
   * own form edits are not checked here (Apply and go-live check them). Undo and Restore put back
   * text that was already there, so they are not checked either. Behind
   * `ASSISTANT_COPILOT_OWNER_TEXT_CHECK_ENABLED`, on by default since FX21.
   */
  private async assertCopilotTextSafe(
    ctx: WorkingCopyContext,
    changes: { field: ConfigFieldDef; before: unknown; after: unknown }[],
    options: RegistryWriteOptions,
  ): Promise<void> {
    if (options.origin !== ChangeOrigin.COPILOT || options.history) return;
    if (options.textChecked) return;
    if (!this.ownerTextCheck) return;
    if (!switchOn(this.config, SWITCHES.copilotOwnerTextCheck)) {
      return;
    }
    const texts: SafetyApplyChange[] = changes
      .filter(
        ({ field }) =>
          field.source === 'working_copy' &&
          JUDGED_OWNER_TEXT_FIELDS.has(field.key),
      )
      .filter(({ before, after }) => versionOf(before) !== versionOf(after))
      .map(({ field, before, after }) => ({
        field: field.key,
        live: before,
        working: after,
      }));
    if (!texts.length) return;
    const chatbot = ctx.chatbot as Chatbot;
    const config = (ctx.draft.draftConfig ?? {}) as {
      safetyPackId?: string | null;
    };
    const result = await this.ownerTextCheck
      .check({
        chatbotId: chatbot.id,
        draftId: ctx.draft.id,
        builderUserId: chatbot.createdBy ?? null,
        safetyPackId: config.safetyPackId ?? null,
        changes: texts,
      })
      .catch(() => null);
    if (result?.ok) return;
    const field =
      changes.find(
        (c) => c.field.key === (result && !result.ok ? result.field : null),
      )?.field ?? changes[0].field;
    const body = {
      errorCode: result && !result.ok ? result.errorCode : 'check_unavailable',
      message:
        result && !result.ok
          ? result.message
          : "Couldn't check this right now. Try again in a minute.",
      details: { field: field.name },
    };
    throw body.errorCode === 'safety_conflict'
      ? new UnprocessableEntityException(body)
      : new ServiceUnavailableException(body);
  }

  /**
   * Good Bots phase 5: a practice step's character brief is owner text a model acts on, so a
   * session saved with a new or changed one gets Apply's owner-text check first, from every path
   * (the form, the copilot's card, a template upgrade). It is not behind a switch: a session goes
   * live on save, so this is the only check a brief gets. Fails closed like Apply: refused is 422
   * `safety_conflict`, not checked is 503 `check_unavailable`, and nothing is written. Briefs the
   * session already had, and Undo and Restore, are not checked again.
   */
  private async assertPracticeBriefsSafe(
    ctx: WorkingCopyContext,
    field: ConfigFieldDef,
    before: unknown,
    after: unknown,
    options: RegistryWriteOptions,
  ): Promise<void> {
    if (field.name !== 'session' || options.history) return;
    const briefs = newPracticeBriefs(before, after);
    if (!briefs.length) return;
    const chatbot = ctx.chatbot as Chatbot;
    const config = (ctx.draft.draftConfig ?? {}) as {
      safetyPackId?: string | null;
    };
    const result = this.ownerTextCheck
      ? await this.ownerTextCheck
          .check({
            chatbotId: chatbot.id,
            draftId: ctx.draft.id,
            builderUserId: chatbot.createdBy ?? null,
            safetyPackId: chatbot.safetyPack ?? config.safetyPackId ?? null,
            changes: [
              { field: PRACTICE_BRIEFS_FIELD, live: null, working: briefs },
            ],
          })
          .catch(() => null)
      : null;
    if (result?.ok) return;
    const body = {
      errorCode: result && !result.ok ? result.errorCode : 'check_unavailable',
      message:
        result && !result.ok
          ? result.message
          : "Couldn't check this right now. Try again in a minute.",
      details: { field: field.name, part: 'practice_character' },
    };
    throw body.errorCode === 'safety_conflict'
      ? new UnprocessableEntityException(body)
      : new ServiceUnavailableException(body);
  }

  /**
   * Where a change made to one field now goes (Good Bots phase 1): a retired field's part, as a
   * value of the lever it moved into; any other field as it is. A confirm card asked before the
   * merge is answered through this, so a yes still changes what it showed.
   */
  leverWrite(field: string, value: unknown): { field: string; value: unknown } {
    const def = configField(field);
    const into = def ? retiredInto(def) : null;
    const lever = into ? familyOf(field)?.asLever(field, value) : null;
    return into && lever != null
      ? { field: into.name, value: lever }
      : { field, value };
  }

  /**
   * AF1: may this person write this field at all? The checks a write makes before it reads or
   * changes anything: a read-only field, the BUILD capability, an Author-only field, a cost
   * setting an Author locked, and the creator rule of the AI and costs (`wallet`) fields. A write
   * runs exactly this (`writeChecked`); the Copilot's core runs it before it shows a card, so it
   * never offers a card that Confirm would refuse (the J45 dead-end card). Refusals are 403s with
   * the write's own error codes.
   */
  async assertMayWrite(
    chatbotId: string,
    name: string,
    userId: number,
    history = false,
  ): Promise<{ field: ConfigFieldDef; roles: ChatbotAccess['roles'] }> {
    const field = this.require(name, history);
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
      userId,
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
    if (field.source === 'wallet') {
      const wallet = this.walletFields();
      if (wallet && !(await wallet.isCreator(chatbotId, userId))) {
        throw new ForbiddenException({
          errorCode: 'only_creator',
          message: AI_COSTS_CREATOR_ONLY,
          details: { field: name },
        });
      }
    }
    return { field, roles };
  }

  private async writeChecked(
    chatbotId: string,
    name: string,
    value: unknown,
    options: RegistryWriteOptions,
  ): Promise<ConfigWriteResult> {
    const { field, roles } = await this.assertMayWrite(
      chatbotId,
      name,
      options.userId,
      Boolean(options.history),
    );
    const isAuthor = can(roles, ChatbotCapability.MANAGE_PEOPLE);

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
    const parsed =
      field.key === 'recipe'
        ? recipeForCreator(
            ctx.chatbot as Chatbot,
            options.userId,
            parseValue(field, value),
            options.origin === ChangeOrigin.COPILOT && !options.history
              ? { value: before }
              : undefined,
          )
        : withSessionSignOff(field, before, parseValue(field, value), options);
    // Good Bots phase 2: only a success measure this bot is offered (Undo and Restore put back
    // what it had).
    if (field.name === SUCCESS_MEASURE_FIELD && !options.history) {
      const problem = measureFitProblem(
        parsed,
        await this.measureOptions(ctx),
        before,
      );
      if (problem) {
        throw new BadRequestException({
          errorCode: 'invalid_value',
          message: problem,
          details: { field: name },
        });
      }
    }
    // Good Bots phase 5: a run mode Ally forced can't be made less safe here, only by Ally.
    assertNotBelowForcedMode(field, ctx.chatbot as Chatbot, parsed);
    // Good Bots phase 5: no risk ladder step below its safety pack's.
    assertRiskLadderFloor(field, ctx.chatbot as Chatbot, parsed);
    // Good Bots phase 5: no follow-up check-in WhatsApp would never let through.
    assertFollowUpsSendable(field, before, parsed, options);
    // Good Bots phase 5: who it serves can't contradict its age check.
    await this.assertAgeCheckFits(
      chatbotId,
      field,
      ctx.chatbot as Chatbot,
      parsed,
    );
    // OX1 D6: the copilot never writes the crisis reply, even when a person confirms its card.
    if (field.copilotNever && options.origin === ChangeOrigin.COPILOT) {
      throw new ForbiddenException({
        errorCode: 'copilot_never',
        message: field.copilotNever,
        details: { field: name },
      });
    }
    // OX1 D6: loosening a safety setting (or any other setting the settings route keeps for its
    // owners) is Authors only, on every path: the form, the copilot and its confirm, and undo.
    if (
      field.source === 'settings' &&
      !isAuthor &&
      changesAdminOnlySetting((ctx.chatbot as Chatbot).settings, {
        ...(((ctx.chatbot as Chatbot).settings ?? {}) as Record<
          string,
          unknown
        >),
        [field.key]: parsed,
      } as never)
    ) {
      throw new ForbiddenException({
        errorCode: 'author_only_loosen',
        message: `Only an Author can make ${field.label.toLowerCase()} less strict.`,
        details: { field: name },
      });
    }
    // Good Bots phase 1, against what people get now: a held change is judged again, the same
    // way, at Apply. OX1's Author rule above answers first for the settings route's own
    // fields; this owner rule covers the rest (the pack's rules among them).
    const rule = safetyWriteRule({
      field,
      live: ctx.live,
      isOwner: isAuthor,
      current: liveValue,
      next: parsed,
      actor: options.actor,
      confirmedBy: options.confirmedBy,
    });
    if (rule === 'owner_only_loosen') throw ownerOnlyLoosen(field.name);
    // OX1 propose-first: nothing the copilot proposes is written, not even to the working copy,
    // until the person approves its change card (a write by the person, confirmed by the card).
    // Safety, access and the like keep their stronger confirm card (`kind: 'confirm'`).
    const proposedByCopilot =
      options.origin === ChangeOrigin.COPILOT &&
      options.actor === ChangeActor.COPILOT &&
      !options.authorAnswered;
    if (rule === 'confirm_required' || proposedByCopilot) {
      throw new ConfirmRequired(
        field,
        before,
        parsed,
        ctx.live,
        rule === 'confirm_required' ? 'confirm' : 'change',
      );
    }
    if (options.checkOnly) {
      throw new PartChecked([{ field, before, after: parsed }]);
    }
    const confirmedBy =
      needsConfirm(field, ctx.live) && options.confirmedBy
        ? options.confirmedBy
        : null;
    await this.assertCopilotTextSafe(
      ctx,
      [{ field, before, after: parsed }],
      options,
    );
    await this.assertPracticeBriefsSafe(ctx, field, before, parsed, options);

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
      ...historyWords(options, fresh.live),
      reason: options.reason ?? null,
      costNote,
      state: staged ? ChangeState.WAITING : ChangeState.LIVE,
      undoes: options.undoes ?? null,
      copilotMessageId: options.copilotMessageId ?? null,
      operationId: options.operationId ?? null,
      // Who said yes to a confirm-first field, and by clicking what; and a template upgrade.
      ...(confirmedBy || options.via
        ? {
            detail: {
              ...(confirmedBy ? { confirmedBy } : {}),
              ...(options.via ? { via: options.via } : {}),
            },
          }
        : {}),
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

  // ── merged levers (Good Bots phase 1) ──────────────────────────────────

  /** A merged lever's write: its value split into the parts it changes (`LeverMerge.split`). */
  private writeLever(
    chatbotId: string,
    field: ConfigFieldDef,
    merge: LeverMerge,
    value: unknown,
    options: RegistryWriteOptions,
  ): Promise<ConfigWriteResult> {
    return this.writeParts(
      chatbotId,
      field,
      (values, ctx) => {
        if (field.readOnly) {
          throw new ForbiddenException({
            errorCode: 'read_only_field',
            message: field.readOnly,
            details: { field: field.name },
          });
        }
        return Object.entries(merge.split(value, values, ctx)).map(
          ([name, part]) => ({ field: configField(name)!, value: part }),
        );
      },
      options,
    );
  }

  /**
   * Write some parts of one lever, all or nothing (Good Bots phase 1). Each part is checked as
   * itself, exactly as a write of that field alone would be: read-only, role, the Author's cost
   * lock, Ally's custom setting, and `safetyWriteRule` (the owner rule, then the confirm rule)
   * against what people get now. Any refusal refuses the whole change before anything is written;
   * a part its own service refuses puts back the parts already written. Each part is then written
   * through its own service, or held for Apply when that is how its field waits.
   *
   * History: one row per part, on that part's own field, carrying the lever's label and, when there
   * are several, one `detail.group` id. One row per part because each part keeps its own way to go
   * live (the working copy, a held setting, at once), its own Discard and its own "newest change"
   * for Undo, and because a pre-merge row on any of these fields has the same shape: Undo and
   * Restore of an old row and of a new one are the same per-part write. Undo and Restore of a row
   * in a group reverse every part of the group together.
   */
  private async writeParts(
    chatbotId: string,
    lever: ConfigFieldDef,
    plan: (values: PartValues, ctx: MergeContext) => PartWrite[],
    options: RegistryWriteOptions,
  ): Promise<ConfigWriteResult> {
    const merge = familyOf(lever.name)!;
    const { roles } = await this.access.assertCan(
      chatbotId,
      ChatbotCapability.BUILD,
      options.userId,
    );
    const isAuthor = can(roles, ChatbotCapability.MANAGE_PEOPLE);
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const state = await this.familyState(merge, ctx);
    const before = merge.compose(state.values, state.ctx);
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
    const parts = plan(state.values, state.ctx);
    const locked =
      !isAuthor &&
      [lever, ...parts.map((p) => p.field)].some(isCostField) &&
      Boolean((await this.session(chatbotId))?.costLocked);
    const refuseAccess = (field: ConfigFieldDef) => {
      if (field.readOnly) {
        throw new ForbiddenException({
          errorCode: 'read_only_field',
          message: field.readOnly,
          details: { field: lever.name },
        });
      }
      if (field.role === 'author' && !isAuthor) {
        throw new ForbiddenException({
          errorCode: 'author_only',
          message: `Only an Author can change ${lever.label.toLowerCase()}.`,
          details: { field: lever.name },
        });
      }
      if (isCostField(field) && locked) {
        throw new ForbiddenException({
          errorCode: 'cost_locked',
          message: `An Author has locked ${lever.label.toLowerCase()}. Ask them to change it.`,
          details: { field: lever.name },
        });
      }
    };
    if (!parts.length) {
      // Nothing changes. As a same-value write always has, it is recorded, with no write.
      refuseAccess(lever);
      if (options.checkOnly) throw new PartChecked([]);
      const stored = state.values[lever.name] ?? null;
      const event = await this.changes.record({
        chatbotId,
        area: ChangeArea.SETTING,
        origin: options.origin,
        actor: options.actor,
        userId: options.userId,
        field: lever.name,
        label: lever.label,
        before: stored,
        after: stored,
        ...historyWords(options, ctx.live),
        reason: options.reason ?? null,
        undoes: options.undoes ?? null,
        copilotMessageId: options.copilotMessageId ?? null,
        operationId: options.operationId ?? null,
        detail: {
          lever: lever.name,
          ...(options.via ? { via: options.via } : {}),
        },
      });
      return {
        event,
        events: [event],
        field: lever.name,
        label: lever.label,
        before,
        after: before,
        version: versionOf(before),
        staged: false,
        costNote: null,
        tryIt: false,
      };
    }

    const checked = parts.map((part) => {
      const field = part.field;
      refuseAccess(field);
      const live = state.live[field.name] ?? null;
      const held = state.held.get(field.name);
      const partBefore = held ? held.after : live;
      const parsed = withSessionSignOff(
        field,
        partBefore,
        parseValue(field, part.value),
        options,
      );
      // Ally's custom reading level or model: never written or replaced here, not even by Undo.
      if (
        isCustomPart(field.name, live, state.ctx) ||
        isCustomPart(field.name, parsed, state.ctx)
      ) {
        throw setByAlly(lever.name);
      }
      // OX1 D6, as on a single field: the copilot never writes the crisis reply, and loosening a
      // setting the settings route keeps for its owners is Authors only.
      if (field.copilotNever && options.origin === ChangeOrigin.COPILOT) {
        throw new ForbiddenException({
          errorCode: 'copilot_never',
          message: field.copilotNever,
          details: { field: lever.name },
        });
      }
      assertNotBelowForcedMode(field, ctx.chatbot as Chatbot, parsed);
      assertRiskLadderFloor(field, ctx.chatbot as Chatbot, parsed);
      assertFollowUpsSendable(field, partBefore, parsed, options);
      const settings = ((ctx.chatbot as Chatbot).settings ?? {}) as Record<
        string,
        unknown
      >;
      if (
        field.source === 'settings' &&
        !isAuthor &&
        changesAdminOnlySetting((ctx.chatbot as Chatbot).settings, {
          ...settings,
          [field.key]: parsed,
        } as never)
      ) {
        throw new ForbiddenException({
          errorCode: 'author_only_loosen',
          message: `Only an Author can make ${lever.label.toLowerCase()} less strict.`,
          details: { field: lever.name },
        });
      }
      const rule = safetyWriteRule({
        field,
        live: ctx.live,
        isOwner: isAuthor,
        current: live,
        next: parsed,
        actor: options.actor,
        confirmedBy: options.confirmedBy,
      });
      return {
        ...part,
        live,
        before: partBefore,
        parsed,
        rule,
        outside: ctx.live && isOutsideStaged(field),
      };
    });
    // The owner rule first, across every part, so no card is shown that could not be confirmed.
    if (checked.some((c) => c.rule === 'owner_only_loosen')) {
      throw ownerOnlyLoosen(lever.name);
    }
    // Good Bots phase 5: an age check can't contradict who it serves; refused before any card.
    for (const c of checked) {
      await this.assertAgeCheckFits(
        chatbotId,
        c.field,
        ctx.chatbot as Chatbot,
        c.parsed,
      );
    }
    const predicted = merge.compose(
      {
        ...state.values,
        ...Object.fromEntries(checked.map((c) => [c.field.name, c.parsed])),
      },
      state.ctx,
    );
    // OX1 propose-first, as on a single field: the copilot's change waits for the person's
    // approval; a part that needs a stronger confirm makes it a confirm card. The card shows the
    // whole lever, before and after; its yes writes that value back, which splits into the same
    // parts.
    const confirm = checked.some((c) => c.rule === 'confirm_required');
    const proposedByCopilot =
      options.origin === ChangeOrigin.COPILOT &&
      options.actor === ChangeActor.COPILOT &&
      !options.authorAnswered;
    if (confirm || proposedByCopilot) {
      throw new ConfirmRequired(
        lever,
        before,
        predicted,
        ctx.live,
        confirm ? 'confirm' : 'change',
      );
    }
    if (options.checkOnly) {
      throw new PartChecked(
        checked.map((c) => ({
          field: c.field,
          before: c.before,
          after: c.parsed,
        })),
      );
    }
    await this.assertCopilotTextSafe(
      ctx,
      checked.map((c) => ({
        field: c.field,
        before: c.before,
        after: c.parsed,
      })),
      options,
    );

    // Write each part that is not held, through its own service. A refusal puts back the rest.
    const written: typeof checked = [];
    try {
      for (const c of checked) {
        if (c.outside) continue;
        const fresh = await this.workingCopy.forChatbot(chatbotId);
        await this.writeTo(
          c.field,
          fresh,
          c.parsed,
          versionOf(c.live),
          options,
          c.live,
        );
        written.push(c);
      }
    } catch (error) {
      await this.putBack(chatbotId, written, options);
      throw error;
    }

    const costNote = leverCostNote(lever.name, before, predicted);
    const group = checked.length > 1 ? randomUUID() : null;
    const events: AssistantChangeEvent[] = [];
    const fresh = await this.workingCopy.forChatbot(chatbotId);
    for (const c of checked) {
      const detail: Record<string, unknown> = {
        lever: lever.name,
        ...(group ? { group } : {}),
        ...(options.via ? { via: options.via } : {}),
        // Who said yes to a confirm-first part, and by clicking what.
        ...(needsConfirm(c.field, ctx.live) && options.confirmedBy
          ? { confirmedBy: options.confirmedBy }
          : {}),
      };
      const partOptions = { ...options, undoes: c.undoes ?? options.undoes };
      if (c.outside) {
        const held = await this.hold(
          chatbotId,
          c.field,
          c.live,
          c.parsed,
          partOptions,
          { label: lever.label, detail, costNote },
        );
        events.push(held.event);
        continue;
      }
      const after = await this.readOne(c.field, fresh);
      const staged = fresh.live && isStagedField(c.field);
      events.push(
        await this.changes.record({
          chatbotId,
          area: ChangeArea.SETTING,
          origin: options.origin,
          actor: options.actor,
          userId: options.userId,
          field: c.field.name,
          label: lever.label,
          before: c.before,
          after,
          ...historyWords(options, fresh.live),
          reason: options.reason ?? null,
          costNote: c.field.costRaising ? costNote : null,
          state: staged ? ChangeState.WAITING : ChangeState.LIVE,
          undoes: partOptions.undoes ?? null,
          copilotMessageId: options.copilotMessageId ?? null,
          operationId: options.operationId ?? null,
          detail,
        }),
      );
    }

    const done = await this.familyState(
      merge,
      await this.workingCopy.forChatbot(chatbotId),
    );
    const after = merge.compose(done.values, done.ctx);
    const own = checked.findIndex((c) => c.field.name === lever.name);
    return {
      event: events[own >= 0 ? own : 0],
      events,
      field: lever.name,
      label: lever.label,
      before,
      after,
      version: versionOf(after),
      staged: events.some((e) => e.state === ChangeState.WAITING),
      costNote,
      tryIt: checked.some((c) => c.field.affectsAnswers),
    };
  }

  /** After a part's own service refused it: the parts already written get their values back. */
  private async putBack(
    chatbotId: string,
    written: { field: ConfigFieldDef; live: unknown }[],
    options: RegistryWriteOptions,
  ): Promise<void> {
    for (const part of [...written].reverse()) {
      try {
        const fresh = await this.workingCopy.forChatbot(chatbotId);
        const now = await this.readOne(part.field, fresh);
        await this.writeTo(
          part.field,
          fresh,
          part.live,
          versionOf(now),
          options,
          now,
        );
      } catch {
        // Best effort: the refusal the person sees is the part that failed.
      }
    }
  }

  /** Every field behind a lever, read once (a held waiting value in place of the live one). */
  private async familyState(
    merge: LeverMerge,
    ctx: WorkingCopyContext,
    homeFields?: Record<string, { value: unknown; version: string }>,
    waiting?: Map<string, AssistantChangeEvent>,
  ): Promise<FamilyState> {
    const defs = merge.fields.map((name) => configField(name)!);
    const home =
      homeFields ??
      (defs.some((def) => def.source === 'home')
        ? await this.homeFields(ctx.chatbot.id)
        : {});
    const held = ctx.live
      ? (waiting ?? (await this.waitingOutside(ctx.chatbot.id)))
      : new Map<string, AssistantChangeEvent>();
    const values: PartValues = {};
    const live: PartValues = {};
    for (const def of defs) {
      live[def.name] = this.readFrom(def, ctx, home);
      const row = held.get(def.name);
      values[def.name] = row ? row.after : live[def.name];
    }
    return {
      values,
      live,
      held,
      ctx: {
        live: ctx.live,
        platformRetrieval: defs.some((def) => def.name === 'retrieval')
          ? await this.platformRetrieval()
          : null,
      },
    };
  }

  /** The platform's retrieval numbers, which the "balanced" reading level stands for. */
  private async platformRetrieval(): Promise<RetrievalSettings> {
    return (await this.settings.get()).retrieval;
  }

  /** The rows a History action on `event` covers: its group's, or itself alone. */
  private async rowsOf(
    chatbotId: string,
    event: AssistantChangeEvent,
  ): Promise<AssistantChangeEvent[]> {
    const group = event.detail?.group;
    if (typeof group !== 'string') return [event];
    const rows = (await this.changes.inGroup(chatbotId, group)).filter(
      (row) => row.area === ChangeArea.SETTING && row.field,
    );
    return rows.length ? rows : [event];
  }

  private leverView(
    field: ConfigFieldDef,
    merge: LeverMerge,
    state: FamilyState,
    live: boolean,
  ): ConfigFieldView {
    const value = merge.compose(state.values, state.ctx);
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
      pending: parts.some((p) => state.held.has(p.name)),
      confirm: parts.some((p) => needsConfirm(p, live)),
      role: parts.some((p) => p.role === 'author') ? 'author' : 'build',
      // A custom reading level or model is Ally's (`lever-presets.ts`).
      readOnly: field.readOnly ?? (value === 'custom' ? SET_BY_ALLY : null),
      costRaising: parts.some((p) => Boolean(p.costRaising)),
      affectsAnswers: parts.some((p) => p.affectsAnswers),
      hint: merge.hint,
      form: merge.form ?? null,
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
    /** Undo this row alone, not the batch card it was part of (the batch's own roll-back). */
    options: { one?: boolean } = {},
  ): Promise<ConfigWriteResult> {
    const event = await this.changes.get(chatbotId, eventId);
    // Good Bots phase 2: a row of an approved batch card: one Undo covers the whole card.
    if (
      event.area === ChangeArea.SETTING &&
      event.operationId &&
      !event.undoes &&
      !options.one
    ) {
      return (
        await this.undoSettingOperation(chatbotId, event.operationId, userId)
      ).result;
    }
    if (event.detail?.kind === FACT_CORRECTION_KIND) {
      return this.undoFactCorrection(chatbotId, event, userId);
    }
    if (event.area === ChangeArea.KNOWLEDGE) {
      // Good Bots phase 2: a passage still waiting to go live is taken out of the waiting list.
      if (event.state === ChangeState.WAITING && !event.undoneBy) {
        return this.discard(chatbotId, eventId, userId);
      }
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
    // Good Bots phase 1: a row on a merged lever's field, old or new, through the lever.
    const merge = familyOf(event.field);
    if (merge) return this.undoParts(chatbotId, event, merge, userId);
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
      // A change still waiting to go live: Undo takes it out of the waiting list. FX15 N12: only
      // it: earlier changes to the field still waiting stay, and its before comes back.
      return this.undoWaiting(chatbotId, event, userId);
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
        prefix: 'undo',
        history: true,
      },
    );
    await this.changes.markUndone(event.id, result.event.id);
    return result;
  }

  /**
   * Good Bots phase 2: Undo of an approved batch card. Every part still in force is undone, newest
   * first, each as its own Undo would (a waiting part is discarded, a merged lever's parts go
   * together). Refused before anything is undone when a part has been changed since: then
   * "Restore this version" brings values back one by one.
   */
  private async undoSettingOperation(
    chatbotId: string,
    operationId: string,
    userId: number,
  ): Promise<{ result: ConfigWriteResult; undone: number }> {
    await this.access.assertCan(chatbotId, ChatbotCapability.BUILD, userId);
    const rows = (
      await this.changes.inOperation(chatbotId, operationId)
    ).filter(
      (row) =>
        row.area === ChangeArea.SETTING &&
        !row.undoes &&
        !row.undoneBy &&
        row.state !== ChangeState.DISCARDED,
    );
    if (!rows.length) {
      throw new ConflictException({
        errorCode: 'already_undone',
        message: 'That change was already undone.',
      });
    }
    for (const row of rows) {
      const latest = await this.changes.latestFor(chatbotId, row.field!);
      if (latest?.id !== row.id) {
        throw new ConflictException({
          errorCode: 'not_newest',
          message:
            'Something changed this since. Use "Restore this version" to bring a value back.',
          details: { field: row.field },
        });
      }
    }
    let result: ConfigWriteResult | null = null;
    let undone = 0;
    for (const row of [...rows].reverse()) {
      // A merged lever's other parts were undone with the first of them.
      const now = await this.changes.get(chatbotId, row.id);
      if (now.undoneBy || now.state === ChangeState.DISCARDED) continue;
      result = await this.undo(chatbotId, row.id, userId, { one: true });
      undone += 1;
    }
    return { result: result!, undone };
  }

  /** OX1: a fact correction's page sentence, detail and notes line, put back from the History. */
  private async undoFactCorrection(
    chatbotId: string,
    event: AssistantChangeEvent,
    userId: number,
  ): Promise<ConfigWriteResult> {
    if (event.undoneBy || event.undoes) {
      throw new ConflictException({
        errorCode: 'already_undone',
        message: 'That change was already undone.',
      });
    }
    await this.home.undoFactCorrection(chatbotId, event.detail as never);
    const undo = await this.changes.record({
      chatbotId,
      area: ChangeArea.KNOWLEDGE,
      origin: ChangeOrigin.FORM,
      actor: ChangeActor.PERSON,
      userId,
      field: 'fact',
      label: event.label ?? 'Detail',
      before: event.after,
      after: event.before,
      prefix: 'undo',
      undoes: event.id,
      detail: { kind: 'fact_correction_undone' },
    });
    await this.changes.markUndone(event.id, undo.id);
    return {
      event: undo,
      field: 'fact',
      label: event.label ?? 'Detail',
      before: event.after,
      after: event.before,
      version: '',
      staged: false,
      costNote: null,
      tryIt: true,
    };
  }

  /**
   * Undo of a row in a merged lever's family (Good Bots phase 1), whether it was recorded before
   * the merge (one field) or after (one row per part, grouped). Every row of the group must still be
   * its field's newest change; the waiting ones are discarded and the rest written back together,
   * each part as itself, so the owner rule and Ally's custom setting still apply.
   */
  private async undoParts(
    chatbotId: string,
    event: AssistantChangeEvent,
    merge: LeverMerge,
    userId: number,
  ): Promise<ConfigWriteResult> {
    await this.access.assertCan(chatbotId, ChatbotCapability.BUILD, userId);
    const rows = await this.rowsOf(chatbotId, event);
    for (const row of rows) {
      if (row.undoneBy) {
        throw new ConflictException({
          errorCode: 'already_undone',
          message: 'That change was already undone.',
        });
      }
      const latest = await this.changes.latestFor(chatbotId, row.field!);
      if (latest?.id !== row.id) {
        throw new ConflictException({
          errorCode: 'not_newest',
          message:
            'Something changed this since. Use "Restore this version" to bring a value back.',
          details: { field: row.field },
        });
      }
    }
    const waiting = rows.filter((row) => row.state === ChangeState.WAITING);
    const live = rows.filter((row) => row.state !== ChangeState.WAITING);
    let result: ConfigWriteResult | null = null;
    if (live.length) {
      result = await this.writeParts(
        chatbotId,
        configField(merge.main)!,
        () =>
          live.map((row) => ({
            field: configField(row.field!)!,
            value: row.before,
            undoes: row.id,
          })),
        {
          actor: ChangeActor.PERSON,
          origin: event.origin,
          userId,
          confirmedBy: 'undo',
          prefix: 'undo',
          history: true,
        },
      );
      for (const [i, row] of live.entries()) {
        await this.changes.markUndone(row.id, result.events![i].id);
      }
    }
    // A change still waiting to go live: Undo takes it out of the waiting list, and only it
    // (FX15 N12): an earlier waiting change to the same part stays.
    for (const row of waiting) {
      const discarded =
        (await this.stepBack(chatbotId, row, userId)) ??
        (await this.discardOne(chatbotId, row, userId));
      result ??= discarded;
    }
    return result!;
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
      event: {
        ...event,
        summary: composeSummary({
          ...event,
          summary: withoutState(event.summary),
          prefix: 'undo',
          state: ChangeState.LIVE,
        }),
      },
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
    // Good Bots phase 2: a batch card's settings, undone together from its change card.
    const first = await this.dataSource
      .getRepository(AssistantChangeEvent)
      .findOne({ where: { chatbotId, operationId } });
    if (first?.area === ChangeArea.SETTING) {
      const { result, undone } = await this.undoSettingOperation(
        chatbotId,
        operationId,
        userId,
      );
      return { operationId: result.event.id, undone };
    }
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
    if (
      row?.area === ChangeArea.KNOWLEDGE &&
      row.state === ChangeState.WAITING
    ) {
      // Good Bots phase 2: the change card's Undo on a passage waiting to go live discards it.
      const discarded = await this.discard(chatbotId, row.id, userId);
      return { operationId: discarded.event.id, undone: 1 };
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
    /** AF2: a restore the Copilot proposed and the person approved says so in the History. */
    origin: ChangeOrigin.FORM | ChangeOrigin.COPILOT = ChangeOrigin.FORM,
  ): Promise<ConfigWriteResult> {
    const event = await this.changes.get(chatbotId, eventId);
    if (event.area !== ChangeArea.SETTING || !event.field) {
      throw new BadRequestException({
        errorCode: 'not_restorable',
        message: 'That change cannot be restored here.',
      });
    }
    // Good Bots phase 1: a row on a merged lever's field brings back every part of its group.
    const merge = familyOf(event.field);
    if (merge) {
      const rows = await this.rowsOf(chatbotId, event);
      return this.writeParts(
        chatbotId,
        configField(merge.main)!,
        () =>
          rows.map((row) => ({
            field: configField(row.field!)!,
            value: to === 'after' ? row.after : row.before,
          })),
        {
          actor: ChangeActor.PERSON,
          origin,
          userId,
          confirmedBy: 'restore',
          prefix: 'restore',
          restoredFrom: event.at,
          history: true,
        },
      );
    }
    return this.writeChecked(
      chatbotId,
      event.field,
      to === 'after' ? event.after : event.before,
      {
        actor: ChangeActor.PERSON,
        origin,
        userId,
        confirmedBy: 'restore',
        prefix: 'restore',
        restoredFrom: event.at,
        history: true,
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
    });
    return { costLocked: locked };
  }

  // ── waiting to go live (P6) ────────────────────────────────────────────

  /** The newest waiting change per field, for settings held outside the working copy. */
  /**
   * Good Bots phase 5: refuse, in plain words, an age check and an audience that contradict each
   * other (`ageCheckConflict`): a bot that serves under-18s can't turn away everyone under 18, and an
   * adults-only bot can't let them in. Judged against the other one as it will be: a waiting change
   * to it, or else the live value.
   */
  private async assertAgeCheckFits(
    chatbotId: string,
    field: ConfigFieldDef,
    chatbot: Chatbot,
    parsed: unknown,
  ): Promise<void> {
    if (field.name !== 'ageCheck' && field.name !== 'audienceAge') return;
    const waiting = await this.waitingOutside(chatbotId);
    const stored = (chatbot.settings ?? {}) as Record<string, unknown>;
    const asItWillBe = (name: string) =>
      name === field.name
        ? parsed
        : waiting.has(name)
          ? waiting.get(name)!.after
          : stored[name];
    const problem = ageCheckConflict(
      asItWillBe('ageCheck'),
      asItWillBe('audienceAge'),
    );
    if (problem) {
      throw new BadRequestException({
        errorCode: 'age_check_conflict',
        message: problem,
        details: { field: field.name },
      });
    }
  }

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
    /** A part of a merged lever: the lever's label, its detail and cost note (Good Bots phase 1). */
    lever?: {
      label: string;
      detail: Record<string, unknown>;
      costNote: string | null;
    },
  ): Promise<ConfigWriteResult> {
    const earlier = (await this.changes.waiting(chatbotId))
      .filter((row) => row.field === field.name)
      .map((row) => row.id);
    await this.changes.setState(earlier, ChangeState.DISCARDED);
    const costNote = lever
      ? field.costRaising
        ? lever.costNote
        : null
      : costNoteFor(field, liveValue, value);
    const label = lever?.label ?? field.label;
    const event = await this.changes.record({
      chatbotId,
      area: ChangeArea.SETTING,
      origin: options.origin,
      actor: options.actor,
      userId: options.userId,
      field: field.name,
      label,
      before: liveValue,
      after: value,
      ...historyWords(options, true),
      reason: options.reason ?? null,
      costNote,
      state: ChangeState.WAITING,
      undoes: options.undoes ?? null,
      copilotMessageId: options.copilotMessageId ?? null,
      operationId: options.operationId ?? null,
      detail: {
        held: 'outside_working_copy',
        ...(options.via ? { via: options.via } : {}),
        ...(lever?.detail ?? {}),
      },
    });
    return {
      event,
      field: field.name,
      label,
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
    if (event.area === ChangeArea.KNOWLEDGE) {
      return this.discardPassage(chatbotId, event, userId);
    }
    const result = await this.discardOne(chatbotId, event, userId);
    // Good Bots phase 1: the other parts of the same lever change wait with it, and go with it.
    for (const row of await this.rowsOf(chatbotId, event)) {
      if (row.id !== event.id && row.state === ChangeState.WAITING) {
        await this.discardOne(chatbotId, row, userId);
      }
    }
    return result;
  }

  /**
   * FX15 N12: Undo of the newest change still waiting to go live. With earlier changes to the same
   * field waiting too, the field goes back to this change's before and those stay waiting; only
   * Discard (the Waiting list) takes a field back to its live value. One Undo used to drop all
   * three of a session's unpublished edits without saying so.
   */
  private async undoWaiting(
    chatbotId: string,
    event: AssistantChangeEvent,
    userId: number,
  ): Promise<ConfigWriteResult> {
    await this.access.assertCan(chatbotId, ChatbotCapability.BUILD, userId);
    return (
      (await this.stepBack(chatbotId, event, userId)) ??
      this.discard(chatbotId, event.id, userId)
    );
  }

  /**
   * FX15 N12: a waiting change undone while earlier changes to its field still wait: the working
   * copy takes this change's before and only this change is dropped. Null when it is the field's
   * only waiting change (or the field isn't held in the working copy): then it is discarded.
   */
  private async stepBack(
    chatbotId: string,
    event: AssistantChangeEvent,
    userId: number,
  ): Promise<ConfigWriteResult | null> {
    const field = event.field ? configField(event.field) : null;
    if (!field || !isStagedField(field)) return null;
    const earlier = (await this.changes.waiting(chatbotId)).filter(
      (row) => row.field === field.name && row.id !== event.id && !row.undoneBy,
    );
    if (!earlier.length) return null;
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const working = (
      ctx.draft.draftConfig as unknown as Record<string, unknown>
    )?.[field.key];
    await this.workingCopy.editField(
      ctx,
      field.key,
      event.before,
      versionOf(working ?? null),
      BotDraftActor.OWNER,
      { record: false },
    );
    await this.changes.setState([event.id], ChangeState.DISCARDED);
    const record = await this.changes.record({
      chatbotId,
      area: ChangeArea.SETTING,
      origin: ChangeOrigin.FORM,
      actor: ChangeActor.PERSON,
      userId,
      field: field.name,
      label: labelNow(field.name, event.label ?? null) ?? field.label,
      before: event.after,
      after: event.before,
      prefix: 'undo',
      state: ChangeState.DISCARDED,
      undoes: event.id,
    });
    await this.changes.markUndone(event.id, record.id);
    return {
      event: record,
      field: field.name,
      label: field.label,
      before: event.after,
      after: event.before,
      version: versionOf(event.before),
      staged: true,
      costNote: null,
      tryIt: false,
    };
  }

  private async discardOne(
    chatbotId: string,
    event: AssistantChangeEvent,
    userId: number,
  ): Promise<ConfigWriteResult> {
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
          { record: false, ...recipeCreatorChecked(ctx, field, userId) },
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
      label: labelNow(field.name, event.label ?? null) ?? field.label,
      before: event.after,
      after: liveValue,
      prefix: 'discard',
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
   * Good Bots phase 2: the copilot adds a passage. Before go-live it is live at once with an Undo
   * (the book's own add, unchanged). On a live good bot it waits for Apply like every other
   * change: out of what people get, in "Your version", in the Waiting list.
   */
  async addPassage(
    chatbotId: string,
    userId: number,
    input: { text: string; chapterId?: string | null },
    options: BookChangeOptions = {},
  ): Promise<{
    operationId: string;
    waitingForCredits: boolean;
    waiting: boolean;
  }> {
    const { operationId, waitingForCredits, waiting } =
      await this.addPassageMade(chatbotId, userId, input, options);
    return { operationId, waitingForCredits, waiting };
  }

  /** `addPassage`, with the passages it made (AF2: the Copilot core reads them back). */
  async addPassageMade(
    chatbotId: string,
    userId: number,
    input: { text: string; chapterId?: string | null },
    options: BookChangeOptions = {},
  ): Promise<{
    operationId: string;
    waitingForCredits: boolean;
    waiting: boolean;
    chunkIds: string[];
  }> {
    if (!this.book) {
      throw new BadRequestException({
        errorCode: 'book_off',
        message:
          "This good bot's knowledge book is not switched on, so you cannot change knowledge.",
      });
    }
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    // RX1 B2: the copilot's passage is cut into its facts (one row each, one change), so each is
    // found on its own instead of the whole paste as one vector.
    const facts = { ...input, byFact: true };
    const result = ctx.live
      ? await this.workingCopy.addWaitingPassage(ctx, userId, facts, options)
      : await this.book.addChunk(chatbotId, userId, facts, options);
    return {
      operationId: result.operationId,
      waitingForCredits: result.waitingForCredits,
      waiting: ctx.live,
      chunkIds: (result as { chunkIds?: string[] }).chunkIds ?? [],
    };
  }

  /**
   * Discard (or Undo) a passage waiting to go live: it never goes live, and the History says so
   * on its own line. Only an added passage waits; any other knowledge change is live already.
   */
  private async discardPassage(
    chatbotId: string,
    event: AssistantChangeEvent,
    userId: number,
  ): Promise<ConfigWriteResult> {
    const chunkId =
      typeof event.detail?.chunkId === 'string' ? event.detail.chunkId : null;
    if (
      event.state !== ChangeState.WAITING ||
      event.undoneBy ||
      event.detail?.kind !== 'chunk_added' ||
      !chunkId
    ) {
      throw new BadRequestException({
        errorCode: 'not_waiting',
        message: 'That change is not waiting to go live.',
      });
    }
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    // RX1 B2: a passage cut into facts is discarded whole.
    for (const id of addedIds({ chunkId, chunkIds: event.detail?.chunkIds })) {
      await this.workingCopy.discardWaitingPassage(ctx, userId, id);
    }
    await this.changes.setState([event.id], ChangeState.DISCARDED);
    const record = await this.changes.record({
      chatbotId,
      area: ChangeArea.KNOWLEDGE,
      origin: ChangeOrigin.FORM,
      actor: ChangeActor.PERSON,
      userId,
      field: event.field,
      label: event.label,
      before: event.after,
      after: null,
      prefix: 'discard',
      state: ChangeState.DISCARDED,
      undoes: event.id,
      detail: { kind: 'chunk_discarded', chunkId },
    });
    await this.changes.markUndone(event.id, record.id);
    return {
      event: record,
      field: event.field ?? 'knowledge',
      label: event.label ?? 'Passage',
      before: event.after,
      after: null,
      version: '',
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
    const waitingRows = await this.changes.waiting(chatbotId);
    // Good Bots phase 1: applying one part of a lever change applies the rest of it too.
    const groups = new Set(
      waitingRows
        .filter((row) => ids?.includes(row.id))
        .map((row) => row.detail?.group)
        .filter((group): group is string => typeof group === 'string'),
    );
    const rows = waitingRows.filter(
      (row) =>
        !ids?.length ||
        ids.includes(row.id) ||
        groups.has(row.detail?.group as string),
    );
    const applied: string[] = [];
    const notApplied: { field: string; errorCode: string }[] = [];
    let warnings: { field: string; message: string }[] = [];

    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const workingFields = [
      ...new Set(
        rows
          .map((row) => (row.field ? configField(row.field) : null))
          .filter((def): def is ConfigFieldDef => !!def && isStagedField(def))
          .map((def) => def.key),
      ),
      // Good Bots phase 2: a waiting passage goes live with the working copy's sources.
      ...(rows.some((row) => row.area === ChangeArea.KNOWLEDGE)
        ? [SOURCES_FIELD]
        : []),
    ];
    if (workingFields.length && ctx.live) {
      // The working copy's Apply runs the owner rule on each change for the person pressing it
      // (Good Bots phase 1): a loosening stays waiting for an owner, in `notApplied`.
      const result = await this.workingCopy.apply(
        { ...ctx, roles },
        workingFields,
      );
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
      // Good Bots phase 1: Ally's custom reading level or model is never written or replaced here.
      // A change held before the merge stays waiting, with its reason, for the person to Discard.
      const custom: MergeContext = {
        live: fresh.live,
        platformRetrieval:
          name === 'retrieval' ? await this.platformRetrieval() : null,
      };
      if (
        isCustomPart(name, current, custom) ||
        isCustomPart(name, next, custom)
      ) {
        notApplied.push({ field: name, errorCode: 'set_by_ally' });
        continue;
      }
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

  /** A field the caller may write; `history`: also a retired one (Undo, Restore). */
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
      leverGroup: leverGroupOf(field),
      value,
      version: versionOf(value),
      staged: live && (isStagedField(field) || isOutsideStaged(field)),
      pending,
      confirm: needsConfirm(field, live),
      role: field.role,
      readOnly: field.readOnly ?? null,
      ...(field.allyOnly ? { allyOnly: true } : {}),
      copilotNever: field.copilotNever ?? null,
      costRaising: Boolean(field.costRaising),
      affectsAnswers: field.affectsAnswers,
      hint: field.hint ?? null,
      form: null,
    };
  }

  /** Good Bots phase 2: what this bot may pick as its success measure, and its suggestion. */
  private measureOptions(ctx: WorkingCopyContext): Promise<MeasureOptions> {
    const chatbot = ctx.chatbot as Chatbot;
    return measureOptionsFor(
      (sql, params) => this.dataSource.query(sql, params),
      {
        id: chatbot.id,
        purpose: purposeOf(ctx.draft.draftConfig ?? {}) ?? chatbot.purpose,
        settings: chatbot.settings,
      },
    );
  }

  /**
   * The success measure as the form and the copilot read it: the choices this bot is offered (and
   * the one it has, if no longer offered), and, while none is set, the suggestion and why.
   */
  private async measureView(
    view: ConfigFieldView,
    ctx: WorkingCopyContext,
  ): Promise<ConfigFieldView> {
    const options = await this.measureOptions(ctx);
    const choices = measureChoices(
      options,
      storedMeasure({ successMeasure: view.value }),
    );
    const unset = view.value === null || view.value === undefined;
    return {
      ...view,
      hint: `${choices.map((c) => c.value).join(' | ')}, or null for the suggestion (${options.suggested})`,
      form: [{ key: null, label: view.label, kind: 'choice', choices }],
      suggested: unset ? { value: options.suggested, why: options.why } : null,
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
      field.source === 'home'
        ? await this.homeFields(ctx.chatbot.id)
        : field.source === 'wallet'
          ? await this.withWallet(ctx.chatbot.id, {})
          : {};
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
        // Good Bots phase 1: "Who can chat" shows WhatsApp's own mode, which WhatsApp checks
        // (`accessModeFor`); writing the bot's mode keeps WhatsApp's in step (`ChatbotService.update`),
        // so an Undo puts back what WhatsApp had.
        if (field.key === 'accessMode') {
          return chatbot.whatsappAccess ?? chatbot.accessMode ?? null;
        }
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
      case 'wallet':
        return homeFields[`wallet:${field.key}`]?.value ?? null;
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
          // The registry records its own History row (with its origin and confirm): without this
          // the working copy recorded a second, form-origin row for the same change.
          {
            record: false,
            ...recipeCreatorChecked(ctx, field, options.userId),
          },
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
          // A session's new practice characters were checked above (`assertPracticeBriefsSafe`).
          field.key === 'session'
            ? { byOwner: true, practiceChecked: true }
            : { byOwner: true },
        );
        return;
      }
      case 'pack':
        await this.home.changePack(chatbotId, {
          pack: String(value ?? ''),
          ...(options.reason ? { reason: options.reason } : {}),
        });
        return;
      case 'wallet': {
        const wallet = this.walletFields();
        if (!wallet) throw new NotFoundException();
        await wallet.write(
          chatbotId,
          field.key as WalletFieldKey,
          value,
          options.userId,
        );
        return;
      }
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
    case 'exactAnswers':
      try {
        return parseExactAnswers(value);
      } catch (error) {
        if (error instanceof ExactAnswersInvalid) throw refuse(error.message);
        throw error;
      }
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
    // Good Bots phase 5: the session library, each script by SS1's rules; null clears it.
    case 'sessionLibrary':
      try {
        return parseSessionLibrary(value);
      } catch (error) {
        if (error instanceof SessionLibraryInvalid) {
          throw new BadRequestException({
            errorCode: 'invalid_value',
            message: error.problems[0].message,
            details: { field: field.name, problems: error.problems },
          });
        }
        throw error;
      }
    case 'alwaysRead': {
      if (value === null) return null;
      const problem = alwaysReadProblem(value);
      if (problem) throw refuse(problem);
      return value;
    }
    // Good Bots phase 2: rated_helpful waits for feedback from people (phase 5).
    // Good Bots phase 5: normal, scripted only or safety only.
    case 'runMode':
      if (!isRunMode(value)) {
        throw refuse('Run mode is normal, scripted_only or safety_only.');
      }
      return value;
    // Good Bots phase 5: what each level of risk does; null puts every level back to its default.
    case 'riskLadder': {
      const problem = riskLadderProblem(value);
      if (problem) throw refuse(problem);
      return normaliseRiskLadder(value);
    }
    // Good Bots phase 5: how its replies read.
    case 'replyStyle': {
      const problem = replyStyleProblem(value);
      if (problem) throw refuse(problem);
      return value;
    }
    // Good Bots phase 5: ask their age and turn away anyone younger (`age-check/age-check.ts`).
    case 'ageCheck': {
      if (value === null) return null;
      const problem = ageCheckProblem(value);
      if (problem) throw refuse(problem);
      const { on, minimumAge } = storedAgeCheck(value);
      return minimumAge === null ? { on } : { on, minimumAge };
    }
    // Good Bots phase 5: "Was this helpful?" after an answer and after a session; null clears it.
    case 'feedback': {
      const problem = feedbackProblem(value);
      if (problem) throw refuse(problem);
      return value;
    }
    // Good Bots phase 5: check-ins after a session; null turns follow-ups off.
    case 'followUps': {
      const problem = followUpsProblem(value);
      if (problem) throw refuse(problem);
      return value ?? null;
    }
    case 'successMeasure': {
      const problem = measureValueProblem(value);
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
    case 'botMonthlyCap':
    case 'conversationCap': {
      // FX20 TR-11: the card refuses what Confirm would, with the same words.
      const refused = capRefusal(usdOrNull(value));
      if (refused) throw refuse(refused);
      return value;
    }
    default:
      return value;
  }
}

/**
 * A batch card's refusal (Good Bots phase 2): the part's own refusal, named, as 422
 * `batch_part_refused`. The owner-text check's refusals pass through as they are (the panel
 * already shows them), and so does anything that is not a refusal.
 */
function batchRefusal(error: unknown, field: string): unknown {
  if (!(error instanceof HttpException)) return error;
  const body = error.getResponse() as Record<string, any> | string;
  const code = typeof body === 'string' ? null : (body?.errorCode ?? null);
  if (code === 'safety_conflict' || code === 'check_unavailable') return error;
  const reason =
    typeof body === 'string' ? body : String(body?.message ?? error.message);
  const label = configField(field)?.label ?? field;
  return new UnprocessableEntityException({
    errorCode: 'batch_part_refused',
    message: batchRefusedMessage(label, reason),
    details: { field, refusal: code, reason },
  });
}

/**
 * Good Bots phase 5: no risk ladder step below its safety pack's floor, on every path (the form, the
 * copilot and its confirm, Undo and Restore), as the settings route refuses it. Only a level the
 * ladder lists counts: a level it leaves out takes the floor.
 */
function assertRiskLadderFloor(
  field: ConfigFieldDef,
  chatbot: Chatbot,
  next: unknown,
): void {
  if (field.name !== 'riskLadder') return;
  const refusal = riskLadderRefusal(chatbot.safetyPack, next);
  if (refusal) throw new BadRequestException(refusal);
}

/**
 * Good Bots phase 5: a save that adds or changes a follow-up check-in WhatsApp would never let
 * through (24 hours or more after the session, with no template) is refused, from the form and the
 * copilot alike. Undo and Restore put back what it had.
 */
function assertFollowUpsSendable(
  field: ConfigFieldDef,
  before: unknown,
  next: unknown,
  options: RegistryWriteOptions,
): void {
  if (field.name !== 'followUps' || options.history) return;
  const problem = unsendableCheckInProblem(before, next);
  if (problem) {
    throw new BadRequestException({
      errorCode: 'invalid_value',
      message: problem,
      details: { field: field.name },
    });
  }
}

/** Good Bots phase 5: a run mode Ally forced can't be made less safe through the registry. */
function assertNotBelowForcedMode(
  field: ConfigFieldDef,
  chatbot: Chatbot,
  next: unknown,
): void {
  if (field.name !== 'runMode' || !isRunMode(next)) return;
  const forced = forcedRunMode(chatbot.settings);
  if (!forced || saferMode(next, forced.mode) === next) return;
  throw new ForbiddenException({
    errorCode: 'set_by_ally',
    // COPY: needs approval
    message: `Ally has set this good bot to ${RUN_MODE_LABELS[forced.mode].split(':')[0].toLowerCase()}. Only Ally can change that.`,
    details: { field: field.name, forced: forced.mode },
  });
}
