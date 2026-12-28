import { randomUUID } from 'crypto';
import {
  pendingMedia,
  publishMedia,
} from '../../chatbot/media/media-library.service';
import {
  PageLookInvalid,
  parsePageLook,
} from '../../chatbot/bot-page/page-look-value';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ExecutionManager } from '../../common/execution/execution-manager';
import {
  ASSISTANT_CHANGE,
  ASSISTANT_CHANGES_APPLIED,
  type AssistantChangeInput,
} from '../../assistant-copilot/type/change-event.type';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../../assistant-copilot/enum/assistant-copilot.enum';
import {
  configField,
  isOutsideStaged,
} from '../../assistant-copilot/config/config-fields';
import {
  ownerOnlyLoosen,
  safetyWriteRule,
} from '../../assistant-copilot/config/safety-write-rule';
import { familyOf } from '../../assistant-copilot/config/lever-merges';
import { can } from '../../chatbot/access/chatbot-roles';
import { Repository } from 'typeorm';
import { BotPageService } from '../../chatbot/bot-page/bot-page.service';
import { Chatbot } from '../../chatbot/entity/chatbot.entity';
import { ChatbotDocument } from '../../chatbot/entity/chatbot-document.entity';
import {
  ChatbotCapability,
  ChatbotMemberRole,
  ChatbotStatus,
} from '../../chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';
import type { ChatbotTestOverride } from '../../chatbot/service/chatbot.service';
import { KbDocumentSourceType } from '../../knowledge-base/enum/knowledge-base.enum';
import {
  KbBookService,
  type BookChangeOptions,
} from '../../knowledge-base/book/kb-book.service';
import { isWaitingPassages } from '../../knowledge-base/book/waiting-passages';
import { KnowledgeBaseService } from '../../knowledge-base/service/knowledge-base.service';
import { LoggerService } from '../../logger/logger.service';
import { BotDraftEntity } from '../entity/bot-draft.entity';
import {
  BotDraftActor,
  BotDraftStatus,
  purposeOf,
} from '../enum/bot-draft.enum';
import { AssistantHomeService } from '../home/assistant-home.service';
import { homeField, HomeFieldInvalid } from '../home/home-fields';
import { SafetyLockedError } from '../safety-pack/safety-lock';
import {
  BotDraftPublishService,
  enabledLanguagesPatch,
  OWNER_NOTES_TITLE,
  pageLanguage,
} from '../service/bot-draft-publish.service';
import {
  BotDraftService,
  DraftPatchRefused,
} from '../service/bot-draft.service';
import type { BotDraft } from '../type/bot-draft.type';
import { ModelRouterSettingsService } from '../../llm/router/model-router-settings.service';
import { previewOf, type PendingPart } from '../../shelf/pending-parts';
import { RecipeViewService } from '../../llm/router/recipe/recipe-view.service';
import {
  CREDITS_GATE,
  CREDITS_REQUIRED,
  type CreditsGate,
} from './credits-gate';
import {
  SAFETY_APPLY_CHECK,
  type SafetyApplyCheck,
} from './safety-apply-check';
import {
  EDITABLE_FIELDS,
  fieldVersion,
  isEditableField,
  mergeWithLive,
  SAFETY_RELEVANT,
  settingsHash,
  SOURCES_FIELD,
  MEDIA_FIELD,
  STAGED_FIELDS,
  workingValues,
  exactAnswersOf,
  isLiveDraft,
  type PendingChange,
  type StagedField,
  builderRecipeOf,
} from './staged-fields';
import { packRulesOf } from '../safety-pack/owner-rules';
import { enabledLanguagesOf } from '../../chatbot/languages/reply-language-for';
import { ChatbotExactAnswersService } from '../../chatbot/exact-answers/chatbot-exact-answers.service';
import { greetingAfterRename, instructionsAfterRename } from '../greeting-name';
import {
  type ExactAnswer,
  EXACT_ANSWER_CRISIS,
  ExactAnswersInvalid,
  normalise,
  parseExactAnswers,
} from '../../chatbot/exact-answers/exact-answer';

/** How often a field edit retries when another field's edit moved the draft first. */
const EDIT_RETRIES = 3;

/** Unstaged fields a reply reads from the chatbot row: on a live chatbot, written as saved. */
const LIVE_WRITE_THROUGH: ReadonlySet<string> = new Set([
  'purpose',
  'purposeNote',
  'audience',
]);

/** Fields written through the assistant home's field saves (same parsing and page writes). */
const HOME_WRITES: Partial<Record<StagedField, string>> = {
  name: 'name',
  assistantName: 'assistantName',
  introduction: 'introduction',
  tone: 'tone',
  instructions: 'instructions',
  declineText: 'declineText',
  suggestedQuestions: 'suggestedQuestions',
};

export interface WorkingCopyContext {
  draft: BotDraftEntity;
  chatbot: Chatbot;
  /** The chatbot has gone live: the working copy waits for Apply (R3). */
  live: boolean;
  /**
   * The caller's roles on the chatbot, from the access check that loaded it. Good Bots phase 1: a
   * hand edit and Apply run the owner rule on them; none (a context built elsewhere) is no owner.
   */
  roles?: readonly ChatbotMemberRole[];
}

/** The caller holds the owner's capability on the chatbot (never assumed without roles). */
const isOwner = (ctx: WorkingCopyContext): boolean =>
  can(ctx.roles ?? [], ChatbotCapability.MANAGE_PEOPLE);

/**
 * Held settings stored on the chatbot's own settings that change a test reply: the registry key and
 * the settings key the engine reads (`home-fields.ts` writes them there).
 */
const HELD_HOME_SETTINGS: Readonly<Record<string, string>> = {
  crisisText: 'crisisEscalationText',
  handover: 'handover',
};

/**
 * Stage 3, the working copy (plan section 3 "Config model"). Every chatbot has a working copy (its
 * `bot_drafts` row, for the chatbot's whole life) and a live configuration (the chatbot row, its
 * page and documents).
 *
 * - Before the chatbot has ever gone live, edits are projected onto the row as they always were
 *   (`BotDraftPublishService.stage`, on every test).
 * - Once live, the test pane runs the working copy as a server-side override (`testOverride`) and
 *   nothing is written to the live chatbot until Apply, which validates the pending diff, runs the
 *   safety check (failing closed) on safety-relevant fields only, and writes them.
 *
 * Each working-copy field has its own version (a hash of its value), so two tabs editing different
 * fields never conflict, and a refused or conflicting edit returns the current value for the client
 * to show beside what was typed.
 */
@Injectable()
export class WorkingCopyService {
  private readonly logger = LoggerService.getInstance(WorkingCopyService.name);

  constructor(
    private readonly drafts: BotDraftService,
    private readonly access: ChatbotAccessService,
    private readonly pages: BotPageService,
    private readonly knowledge: KnowledgeBaseService,
    private readonly home: AssistantHomeService,
    private readonly publisher: BotDraftPublishService,
    @InjectRepository(Chatbot)
    private readonly chatbots: Repository<Chatbot>,
    @InjectRepository(ChatbotDocument)
    private readonly chatbotDocuments: Repository<ChatbotDocument>,
    @Inject(SAFETY_APPLY_CHECK) private readonly safety: SafetyApplyCheck,
    @Optional() @Inject(CREDITS_GATE) private readonly credits?: CreditsGate,
    // Book plan P4: a hand edit also goes to the unified change history (the copilot records
    // its own through the config registry).
    @Optional() private readonly emitter?: EventEmitter2,
    // OX1 §3: the live exact answers. Optional for specs (none then).
    @Optional() private readonly exactAnswers?: ChatbotExactAnswersService,
    // Good Bots phase 2: passages the copilot adds to a live bot wait for Apply.
    @Optional() private readonly book?: KbBookService,
    // MESH3: forget a bot's cached route settings when Apply writes its recipe.
    @Optional() private readonly routerSettings?: ModelRouterSettingsService,
  ) {}

  /**
   * MESH5: writes shelf and designed parts on Publish. Registered by the shelf module (which imports
   * this one), as the copilot registers template lever presets; without it nothing is ever staged.
   */
  private pendingPartsWriter?: (
    chatbot: Chatbot,
    parts: PendingPart[],
  ) => Promise<void>;

  registerPendingPartsWriter(
    writer: (chatbot: Chatbot, parts: PendingPart[]) => Promise<void>,
  ): void {
    this.pendingPartsWriter = writer;
  }

  /**
   * AF3-L: releases. Registered by the Copilot's releases code; without it Apply is as before.
   * `before` refuses a Publish on a live bot whose waiting changes have no behaviour diff, or
   * whose diff failed a safety check (no override); `after` records the new release.
   */
  private releaseGate?: {
    before(ctx: WorkingCopyContext): Promise<void>;
    after(ctx: WorkingCopyContext, applied: string[]): Promise<void>;
  };

  registerReleaseGate(gate: {
    before(ctx: WorkingCopyContext): Promise<void>;
    after(ctx: WorkingCopyContext, applied: string[]): Promise<void>;
  }): void {
    this.releaseGate = gate;
  }

  // ── loading ────────────────────────────────────────────────────────────

  static isLive(draft: BotDraftEntity, chatbot: Pick<Chatbot, 'status'>) {
    return isLiveDraft(draft, chatbot);
  }

  /** A draft (by its id) as a working copy the caller may edit. 404 for someone else's. */
  async forDraft(
    draftId: string,
    role = ChatbotMemberRole.EDITOR,
  ): Promise<WorkingCopyContext> {
    const draft = await this.drafts.findById(draftId);
    if (!draft?.chatbotId || draft.status === BotDraftStatus.ABANDONED) {
      throw new NotFoundException('That good bot was not found.');
    }
    const { chatbot, roles } = await this.access.assert(draft.chatbotId, role);
    return {
      draft,
      chatbot,
      live: WorkingCopyService.isLive(draft, chatbot),
      roles,
    };
  }

  /** A chatbot's working copy, created from the live chatbot when it has none yet. */
  async forChatbot(
    chatbotId: string,
    role = ChatbotMemberRole.EDITOR,
  ): Promise<WorkingCopyContext> {
    const { chatbot, roles } = await this.access.assert(chatbotId, role);
    let draft = await this.drafts.findWorkingCopy(chatbotId);
    if (!draft) {
      const live = await this.liveValues(chatbot, null);
      draft = await this.drafts.createWorkingCopy(
        chatbot,
        configFromLive(chatbot, live),
        baseOf(live),
      );
    }
    return {
      draft,
      chatbot,
      live: WorkingCopyService.isLive(draft, chatbot),
      roles,
    };
  }

  // ── reading ────────────────────────────────────────────────────────────

  /**
   * Good Bots phase 3: the chatbot and its working copy for a read that writes nothing and checks no
   * access: the mistakes checklist, which the go-live gate runs for any caller (a viewer reading the
   * checklist, a background job). The caller has checked access where one is needed.
   */
  async peek(chatbotId: string): Promise<{
    chatbot: Chatbot;
    draft: BotDraftEntity | null;
    live: boolean;
  } | null> {
    const chatbot = await this.chatbots.findOne({ where: { id: chatbotId } });
    if (!chatbot) return null;
    const draft = await this.drafts.peekWorkingCopy(chatbotId);
    return {
      chatbot,
      draft,
      live: draft
        ? WorkingCopyService.isLive(draft, chatbot)
        : chatbot.status !== ChatbotStatus.DRAFT,
    };
  }

  /**
   * The live chatbot's staged fields, as the working copy holds them. `draft` gives the Owner notes
   * document; null for a chatbot with no working copy yet.
   */
  async liveValues(
    chatbot: Chatbot,
    draft: Pick<BotDraftEntity, 'source'> | null,
  ): Promise<Record<StagedField, unknown>> {
    const view = await this.pages.view(chatbot);
    const persona = (chatbot.persona ?? {}) as Chatbot['persona'] & {
      languages?: string[];
    };
    return {
      name: (chatbot.name ?? '').trim(),
      assistantName: (persona.displayName ?? '').trim(),
      introduction: (persona.greeting ?? '').trim(),
      tone: (persona.tone ?? '').trim(),
      instructions: (persona.systemPrompt ?? '').trim(),
      // RX1 E4: what the live bot replies in. A bot published before publish wrote
      // `persona.languages` holds them only in `settings.enabledLanguages`; reading just the
      // default language made every multi-language bot show "1 change not published yet".
      languages: [...enabledLanguagesOf(chatbot as never)],
      suggestedQuestions: [...(view.settings.suggestedQuestions ?? [])],
      declineText: String(chatbot.settings?.declineText ?? '').trim(),
      extraNever: [...(chatbot.rules?.never ?? [])],
      packRules: packRulesOf(chatbot.rules?.packRules),
      ownerNotes: (await this.liveNotes(draft)).trim(),
      exactAnswers: this.exactAnswers
        ? await this.exactAnswers.live(chatbot.id)
        : [],
      // CP1: the published look (the page view computes it; null for a view without one).
      pageLook: view.look ?? null,
      // MESH3: the live recipe's parts and limits (null while the recipe is off).
      recipe: builderRecipeOf((chatbot as { recipe?: unknown }).recipe ?? {}),
      // MESH5: the live bot never has parts waiting; a non-empty working value is a change.
      pendingParts: [],
    };
  }

  private async liveNotes(
    draft: Pick<BotDraftEntity, 'source'> | null,
  ): Promise<string> {
    const id = draft?.source?.ownerNotesDocumentId;
    if (!id) return '';
    try {
      const document = await this.knowledge.getForChatbot(id);
      return document.isArchived ? '' : (document.rawText ?? '');
    } catch {
      return '';
    }
  }

  /**
   * Brings the working copy in step with the live chatbot (the three-way merge): a field nobody
   * edited in the working copy follows the live value, so an edit made on the live chatbot
   * elsewhere is never reported as a change that Apply would undo. Persisted when anything moved.
   */
  async sync(ctx: WorkingCopyContext): Promise<{
    draft: BotDraftEntity;
    live: Record<StagedField, unknown>;
    pending: StagedField[];
    conflicted: StagedField[];
  }> {
    const live = await this.liveValues(ctx.chatbot, ctx.draft);
    let draft = ctx.draft;
    for (let attempt = 0; ; attempt++) {
      const merged = mergeWithLive(
        workingValues(draft.draftConfig),
        live,
        draft.liveBase ?? {},
      );
      const moved =
        Object.keys(merged.adopt).length > 0 ||
        JSON.stringify(merged.base) !== JSON.stringify(draft.liveBase ?? {});
      if (!moved) {
        return {
          draft,
          live,
          pending: merged.pending,
          conflicted: merged.conflicted,
        };
      }
      try {
        draft = await this.drafts.update(draft, {
          draftConfig: { ...draft.draftConfig, ...merged.adopt } as BotDraft,
          liveBase: merged.base,
        });
        return {
          draft,
          live,
          pending: merged.pending,
          conflicted: merged.conflicted,
        };
      } catch (error) {
        if (!(error instanceof ConflictException) || attempt >= EDIT_RETRIES) {
          throw error;
        }
        draft = (await this.drafts.findById(draft.id)) ?? draft;
      }
    }
  }

  /** `GET .../pending`: what Apply would publish, field by field. */
  async pending(ctx: WorkingCopyContext) {
    if (!ctx.live) {
      return {
        live: false,
        changes: [] as PendingChange[],
        settingsHash: settingsHash(ctx.draft.draftConfig),
        liveVersion: null,
      };
    }
    const synced = await this.sync(ctx);
    const changes = await this.diff(synced.draft, synced.live, synced);
    return {
      live: true,
      changes,
      settingsHash: settingsHash(
        synced.draft.draftConfig,
        synced.draft.source?.pendingDocumentIds ?? [],
      ),
      liveVersion: fieldVersion(synced.live),
    };
  }

  private async diff(
    draft: BotDraftEntity,
    live: Record<StagedField, unknown>,
    merged: { pending: StagedField[]; conflicted: StagedField[] },
  ): Promise<PendingChange[]> {
    const working = workingValues(draft.draftConfig);
    const changes: PendingChange[] = merged.pending.map((field) => ({
      field,
      live: live[field],
      working: working[field],
      liveVersion: fieldVersion(live[field]),
      workingVersion: fieldVersion(working[field]),
      safetyRelevant: SAFETY_RELEVANT.has(field),
      liveChangedElsewhere: merged.conflicted.includes(field),
    }));
    const staged = draft.source?.pendingDocumentIds ?? [];
    if (staged.length) {
      const all: {
        id: string;
        title: string;
        status: string;
        waiting?: boolean;
        passages?: number;
      }[] = await this.chatbotDocuments.manager.query(
        `SELECT d.id, d.title, d.status, ${isWaitingPassages('d')} AS waiting,
                (SELECT count(*)::int FROM kb_document_chunks c
                  WHERE c.document_id = d.id AND c.state = 'live') AS passages
           FROM kb_documents d
          WHERE d.id = ANY($1) AND d.archived_at IS NULL ORDER BY d."createdAt"`,
        [staged],
      );
      // Good Bots phase 2: the waiting source counts only while a passage waits in it.
      const empty = new Set(
        all.filter((r) => r.waiting && !Number(r.passages)).map((r) => r.id),
      );
      const rows = all.filter((r) => !empty.has(r.id));
      if (staged.some((id) => !empty.has(id))) {
        changes.push({
          field: SOURCES_FIELD,
          live: null,
          working: rows.map((r) => ({
            id: r.id,
            title: r.title,
            status: r.status,
            ...(r.waiting ? { passages: Number(r.passages) } : {}),
          })),
          liveVersion: fieldVersion(null),
          workingVersion: fieldVersion(
            rows.map((r) => (r.waiting ? `${r.id}:${r.passages}` : r.id)),
          ),
          safetyRelevant: true,
          liveChangedElsewhere: false,
        });
      }
    }
    // MM1: the media library's changes, one line per file (TEXTS-MM1 §1e).
    const media = await pendingMedia(
      this.chatbotDocuments.manager,
      draft.chatbotId ?? '',
    ).catch(() => []);
    if (media.length) {
      changes.push({
        field: MEDIA_FIELD,
        live: null,
        working: media,
        liveVersion: fieldVersion(null),
        workingVersion: fieldVersion(media),
        safetyRelevant: false,
        liveChangedElsewhere: false,
      });
    }
    return changes;
  }

  // ── editing one field ──────────────────────────────────────────────────

  /**
   * One working-copy field, refused when `version` (the hash of the value the edit started from) is
   * stale. Different fields never conflict: a draft moved by another field's edit is re-read and the
   * edit retried. A refusal or a conflict returns the current value and version in `details`, so the
   * client keeps the typed text beside it ("not applied", Reload, Overwrite).
   */
  async editField(
    ctx: WorkingCopyContext,
    field: string,
    value: unknown,
    version: string,
    actor: BotDraftActor = BotDraftActor.OWNER,
    options: {
      // Book plan P6: a "Discard" from the Waiting panel puts the live value back and records its
      // own History line, so this edit must not add a second one.
      record?: boolean;
      /**
       * Good Bots phase 1: a person's hand edit of one field (`PATCH bot-drafts/:id/fields/:field`)
       * runs the owner rule on the caller's roles, against the working value it replaces: loosening
       * a safety rule is an owner's. Settings → Safety rules checks each change itself first, and
       * Discard puts back what people already get, so neither asks for it.
       */
      ownerRule?: boolean;
      /** MESH3: the recipe is the creator's (they pay); only the builder route, which checks, sets this. */
      creatorChecked?: boolean;
    } = {},
  ) {
    // MESH5: only the shelf's own add path stages parts (as the server), after the part's checks;
    // no client patch can put an unchecked part in the working copy.
    if (field === 'pendingParts' && actor !== BotDraftActor.SYSTEM) {
      throw new ForbiddenException({
        errorCode: 'shelf_only',
        message: 'Parts are added from the shelf.',
      });
    }
    if (field === 'recipe' && !options.creatorChecked) {
      throw new ForbiddenException({
        errorCode: 'only_creator',
        message: 'Only the person who made this bot can change this.',
      });
    }
    if (!isEditableField(field) && field !== 'pendingParts') {
      throw new BadRequestException({
        errorCode: 'unknown_field',
        message: `"${field}" can't be changed here.`,
        details: { field, editable: EDITABLE_FIELDS },
      });
    }
    if (field === 'exactAnswers') await this.refuseCrisisQuestion(ctx, value);
    let draft = ctx.draft;
    if (ctx.live) draft = (await this.sync(ctx)).draft;
    for (let attempt = 0; ; attempt++) {
      const current = draft.draftConfig[field as keyof BotDraft];
      const currentVersion = fieldVersion(current);
      if (options.ownerRule) this.assertOwnerRule(ctx, field, current, value);
      if (currentVersion !== version) {
        throw new ConflictException({
          errorCode: 'stale_field',
          message:
            'This changed while you were editing. Here is what it says now.',
          details: { field, value: current ?? null, version: currentVersion },
        });
      }
      if (currentVersion === fieldVersion(value)) {
        return this.fieldResult(draft, field, ctx.live);
      }
      // FX21 TA-24: a rename carries a greeting Ally generated with the old name (never the
      // builder's own words), in the same edit, so it waits for Apply with the name on a live bot.
      const introBefore = draft.draftConfig.introduction;
      const introAfter =
        field === 'name' && typeof value === 'string'
          ? greetingAfterRename(
              introBefore,
              typeof current === 'string' ? current : null,
              value,
            )
          : null;
      // A bot started from a template is named after the template is applied: its instructions
      // still say the default name. Before it is live they take the real name in the same edit.
      const instructionsAfter =
        field === 'name' && typeof value === 'string' && !ctx.live
          ? instructionsAfterRename(
              draft.draftConfig.instructions,
              typeof current === 'string' ? current : null,
              value,
            )
          : null;
      try {
        const { draft: saved } = await this.drafts.applyPatch(
          draft,
          // A field newer than the draft (book plan D1's `audience`) is added the first time:
          // a JSON Patch replace refuses a key that is not there yet.
          [
            {
              op: current === undefined ? 'add' : 'replace',
              path: `/${field}`,
              value,
            },
            ...(introAfter !== null
              ? [
                  {
                    op: 'replace' as const,
                    path: '/introduction',
                    value: introAfter,
                  },
                ]
              : []),
            ...(instructionsAfter !== null
              ? [
                  {
                    op: 'replace' as const,
                    path: '/instructions',
                    value: instructionsAfter,
                  },
                ]
              : []),
          ],
          actor,
          { target: 'draft', workingCopy: true },
        );
        await this.drafts.touch(saved.id);
        if (ctx.live) await this.writeThroughToLive(ctx.chatbot, saved, field);
        if (ctx.live && introAfter !== null) {
          await this.writeThroughToLive(ctx.chatbot, saved, 'introduction');
        }
        if (
          introAfter !== null &&
          actor !== BotDraftActor.COPILOT &&
          options.record !== false
        ) {
          this.emitter?.emit(ASSISTANT_CHANGE, {
            chatbotId: ctx.chatbot.id,
            area: ChangeArea.SETTING,
            origin: ChangeOrigin.FORM,
            actor: ChangeActor.PERSON,
            userId: Number(ExecutionManager.getUserId() ?? 0) || null,
            field: 'introduction',
            label: configField('introduction')?.label ?? 'introduction',
            before: introBefore ?? null,
            after: introAfter,
            botLive: ctx.live,
            state: ctx.live ? ChangeState.WAITING : ChangeState.LIVE,
          } satisfies AssistantChangeInput);
        }
        if (actor !== BotDraftActor.COPILOT && options.record !== false) {
          const staged =
            ctx.live && (STAGED_FIELDS as readonly string[]).includes(field);
          this.emitter?.emit(ASSISTANT_CHANGE, {
            chatbotId: ctx.chatbot.id,
            area: ChangeArea.SETTING,
            origin: ChangeOrigin.FORM,
            actor: ChangeActor.PERSON,
            userId: Number(ExecutionManager.getUserId() ?? 0) || null,
            field,
            label: configField(field)?.label ?? field,
            before: current ?? null,
            after: value ?? null,
            // Said in words from the field, its before and after (change-sentence.ts).
            botLive: ctx.live,
            state: staged ? ChangeState.WAITING : ChangeState.LIVE,
          } satisfies AssistantChangeInput);
        }
        return this.fieldResult(saved, field, ctx.live);
      } catch (error) {
        if (error instanceof DraftPatchRefused) {
          const body = error.getResponse() as Record<string, unknown>;
          throw new BadRequestException({
            ...body,
            details: {
              ...((body.details as object) ?? {}),
              field,
              value: current ?? null,
              version: currentVersion,
            },
          });
        }
        const stale =
          error instanceof ConflictException &&
          (error.getResponse() as { errorCode?: string })?.errorCode ===
            'stale_version';
        if (!stale || attempt >= EDIT_RETRIES) throw error;
        draft = (await this.drafts.findById(draft.id)) ?? draft;
      }
    }
  }

  /**
   * The owner rule on a hand edit (Good Bots phase 1): 403 `owner_only_loosen` when someone who
   * isn't an owner loosens a safety field. No field edited here asks first; one that did would be
   * refused too (a hand edit has no confirm step).
   */
  private assertOwnerRule(
    ctx: WorkingCopyContext,
    field: string,
    current: unknown,
    value: unknown,
  ): void {
    const def = configField(field);
    if (!def) return;
    const rule = safetyWriteRule({
      field: def,
      live: ctx.live,
      isOwner: isOwner(ctx),
      current,
      next: value,
      actor: ChangeActor.PERSON,
    });
    if (rule === 'owner_only_loosen') throw ownerOnlyLoosen(field);
    if (rule === 'confirm_required') {
      throw new ConflictException({
        errorCode: 'confirm_required',
        message: `Changing ${def.label.toLowerCase()} needs your confirmation.`,
        details: { field },
      });
    }
  }

  /**
   * OX1 D4: an owner's answer to a question people ask (a checkup gap, an unanswered question, a
   * thumbs-down correction), as an exact answer in the working copy: waiting for Publish changes
   * once the assistant is live. A question already there gets the new answer; its Hindi and
   * Hinglish answers are dropped, since they said the old one.
   */
  async addExactAnswer(
    chatbotId: string,
    input: {
      question: string;
      answer: string;
      origin: NonNullable<ExactAnswer['origin']>;
    },
    role = ChatbotMemberRole.EDITOR,
  ): Promise<{ staged: boolean; waiting: number; id: string }> {
    for (let attempt = 0; ; attempt++) {
      let ctx = await this.forChatbot(chatbotId, role);
      if (ctx.live) ctx = { ...ctx, draft: (await this.sync(ctx)).draft };
      const raw = ctx.draft.draftConfig.exactAnswers;
      const list = exactAnswersOf(raw);
      const key = normalise(input.question);
      const at = list.findIndex((item) => normalise(item.question) === key);
      const id = at >= 0 ? list[at].id : `ea_${randomUUID().slice(0, 8)}`;
      const answers = { en: input.answer.trim() };
      const next =
        at >= 0
          ? list.map((item, n) =>
              n === at ? { ...item, answers, on: true } : item,
            )
          : [
              ...list,
              {
                id,
                question: input.question.trim(),
                wordings: [],
                answers,
                on: true,
                origin: input.origin,
              },
            ];
      try {
        await this.editField(ctx, 'exactAnswers', next, fieldVersion(raw));
      } catch (error) {
        const stale =
          error instanceof ConflictException &&
          (error.getResponse() as { errorCode?: string })?.errorCode ===
            'stale_field';
        if (!stale || attempt >= EDIT_RETRIES) throw error;
        continue;
      }
      const waiting = ctx.live
        ? (await this.pending(await this.forChatbot(chatbotId, role))).changes
            .length
        : 0;
      return { staged: ctx.live, waiting, id };
    }
  }

  /**
   * E16: a new question or wording the crisis check would catch always gets the crisis reply, so
   * it can't be saved as an exact answer. Only what this edit adds is checked.
   */
  private async refuseCrisisQuestion(
    ctx: WorkingCopyContext,
    value: unknown,
  ): Promise<void> {
    if (!this.exactAnswers) return;
    const texts = (list: ExactAnswer[]) =>
      list.flatMap((item) => [item.question, ...item.wordings]);
    const before = new Set(
      texts(exactAnswersOf(ctx.draft.draftConfig.exactAnswers)),
    );
    const added = texts(exactAnswersOf(value)).filter((t) => !before.has(t));
    const found = await this.exactAnswers.crisisQuestion(ctx.chatbot, added);
    if (found) {
      throw new BadRequestException({
        errorCode: 'crisis_question',
        message: EXACT_ANSWER_CRISIS,
        details: { field: 'exactAnswers', question: found },
      });
    }
  }

  /**
   * What it's for and who it serves are not staged (no Apply), and their History line says
   * "updated": on a live chatbot they reach it as they are saved, the way publish writes them.
   * Before this, a live bot's edit to them stayed in the working copy and never reached a reply.
   */
  private async writeThroughToLive(
    chatbot: Chatbot,
    draft: BotDraftEntity,
    field: string,
  ): Promise<void> {
    if (!LIVE_WRITE_THROUGH.has(field)) return;
    const config = draft.draftConfig;
    if (field === 'audience') {
      const fresh =
        (await this.chatbots.findOne({ where: { id: chatbot.id } })) ?? chatbot;
      await this.chatbots.update({ id: chatbot.id }, {
        persona: {
          ...(fresh.persona ?? {}),
          audience: config.audience?.trim() || undefined,
        },
      } as never);
      return;
    }
    await this.chatbots.update({ id: chatbot.id }, {
      purpose: purposeOf(config),
      purposeNote: config.purposeNote?.trim() || null,
    } as never);
  }

  private fieldResult(draft: BotDraftEntity, field: string, live: boolean) {
    const value = draft.draftConfig[field as keyof BotDraft] ?? null;
    return {
      field,
      value,
      version: fieldVersion(value),
      settingsHash: settingsHash(
        draft.draftConfig,
        draft.source?.pendingDocumentIds ?? [],
      ),
      /** True when this reaches customers only on Apply. */
      staged: live && (STAGED_FIELDS as readonly string[]).includes(field),
    };
  }

  /** Every editable field's value and version, for the form's first load. */
  fields(draft: BotDraftEntity) {
    const out: Record<string, { value: unknown; version: string }> = {};
    for (const field of EDITABLE_FIELDS) {
      const value = draft.draftConfig[field as keyof BotDraft] ?? null;
      out[field] = { value, version: fieldVersion(value) };
    }
    return out;
  }

  // ── testing ────────────────────────────────────────────────────────────

  /**
   * The server-side override a live chatbot's test runs with: the working copy's staged fields and
   * the documents it would answer from after Apply. Built here only; nothing comes from the client.
   * `waitFor` names documents whose fresh text should be searchable before the reply.
   */
  async testOverride(ctx: WorkingCopyContext): Promise<{
    override: ChatbotTestOverride;
    waitFor: string[];
    draft: BotDraftEntity;
  }> {
    const synced = await this.sync(ctx);
    let draft = synced.draft;
    const working = workingValues(draft.draftConfig);
    const attached = (
      await this.chatbotDocuments.find({
        where: { chatbotId: ctx.chatbot.id },
        select: ['documentId'],
      })
    ).map((row) => row.documentId);
    const liveNotesId = draft.source?.ownerNotesDocumentId ?? null;
    const waitFor: string[] = [];
    let notesId: string | null = liveNotesId;
    if (synced.pending.includes('ownerNotes')) {
      notesId = await this.workingNotes(ctx, draft, String(working.ownerNotes));
      draft = (await this.drafts.findById(draft.id)) ?? draft;
      if (notesId) waitFor.push(notesId);
    }
    const documentIds = [
      ...new Set([
        ...attached.filter((id) => id !== liveNotesId),
        ...(notesId ? [notesId] : []),
        ...(draft.source?.pendingDocumentIds ?? []),
      ]),
    ];
    const languages = working.languages as string[];
    const declineText = String(working.declineText ?? '');
    const settings = { ...(ctx.chatbot.settings ?? {}) } as Record<
      string,
      unknown
    >;
    // Set to undefined, not deleted: the test merges these over the live settings, so a deleted key
    // would bring the live text back into "Your version".
    settings.declineText = declineText || undefined;
    const held = await this.heldOutside(ctx.chatbot.id);
    const rules = {
      ...(ctx.chatbot.rules ?? { never: [] }),
      never: working.extraNever as string[],
      packRules: working.packRules as Chatbot['rules']['packRules'],
    } as Chatbot['rules'];
    for (const [key, value] of Object.entries(held.settings)) {
      settings[key] = value;
    }
    if (held.avoidTopics) {
      (rules as { avoid?: string[] }).avoid = held.avoidTopics;
    }
    // MESH5: shelf parts waiting for Publish, so the test answers as the bot will after it.
    const waiting = previewOf(working.pendingParts as PendingPart[]);
    if (waiting.session) settings.session = waiting.session;
    return {
      draft,
      waitFor,
      override: {
        readOnly: true,
        name: String(working.name),
        persona: {
          displayName: String(working.assistantName),
          greeting: String(working.introduction),
          tone: String(working.tone),
          systemPrompt: String(working.instructions),
          defaultLanguage: languages[0] ?? 'en',
        },
        settings: settings as Chatbot['settings'],
        rules,
        documentIds,
        exactAnswers: working.exactAnswers as ExactAnswer[],
        ...(waiting.rules.length ? { previewRules: waiting.rules } : {}),
        ...(held.answerMode ? { answerMode: held.answerMode } : {}),
        ...(held.model !== undefined ? { model: held.model } : {}),
        ...(held.safetyPack ? { safetyPack: held.safetyPack } : {}),
      },
    };
  }

  /**
   * Assistant book P8 (story F2, "Your version"): answer settings held outside the working copy
   * until Apply (P6: how it answers, the model, how much it reads, topics to avoid …), newest
   * waiting value per field, so the working-copy test answers as the assistant will after Apply.
   * Good Bots phase 2 holds every setting on a live bot, so this also carries the held ones that
   * shape a reply from elsewhere: the reply to someone at risk, reaching a person, the safety
   * setting. Read straight from the change history (`assistant_change_events`): this module never
   * imports the copilot module that writes it.
   */
  async heldOutside(chatbotId: string): Promise<{
    settings: Record<string, unknown>;
    answerMode?: Chatbot['answerMode'];
    model?: Chatbot['model'];
    avoidTopics?: string[];
    safetyPack?: string;
  }> {
    const out: {
      settings: Record<string, unknown>;
      answerMode?: Chatbot['answerMode'];
      model?: Chatbot['model'];
      avoidTopics?: string[];
      safetyPack?: string;
    } = { settings: {} };
    let rows: Array<{ field: string; after: unknown }> = [];
    try {
      rows = await this.chatbotDocuments.manager.query(
        `SELECT DISTINCT ON (field) field, after FROM assistant_change_events
          WHERE "chatbotId" = $1 AND state = 'waiting' AND "undoneBy" IS NULL
            AND field IS NOT NULL
          ORDER BY field, at DESC`,
        [chatbotId],
      );
    } catch {
      // No change history (the copilot's tables are not there): nothing is held.
      return out;
    }
    for (const row of rows) {
      const def = configField(row.field);
      if (!def || !isOutsideStaged(def)) continue;
      if (def.source === 'settings') out.settings[def.key] = row.after;
      else if (def.source === 'chatbot' && def.key === 'answerMode') {
        out.answerMode = row.after as Chatbot['answerMode'];
      } else if (def.source === 'chatbot' && def.key === 'model') {
        out.model = (row.after ?? null) as Chatbot['model'];
      } else if (def.source === 'home' && def.key === 'avoidTopics') {
        out.avoidTopics = Array.isArray(row.after)
          ? (row.after as string[])
          : [];
      } else if (def.source === 'home' && def.key in HELD_HOME_SETTINGS) {
        // Undefined, not deleted, when cleared: see `testOverride`.
        out.settings[HELD_HOME_SETTINGS[def.key]] = row.after || undefined;
      } else if (def.source === 'pack' && typeof row.after === 'string') {
        if (row.after) out.safetyPack = row.after;
      }
      // `language` (the page's own language) does not change a test reply.
    }
    return out;
  }

  /**
   * The working copy's own notes document on a live chatbot: owned by the chatbot, never on it, so
   * only a working-copy test reads it. Created once, then updated (unchanged text is a no-op).
   */
  private async workingNotes(
    ctx: WorkingCopyContext,
    draft: BotDraftEntity,
    text: string,
  ): Promise<string | null> {
    if (!text.trim()) return null;
    const existing = draft.source?.workingNotesDocumentId ?? null;
    try {
      if (existing) {
        await this.knowledge.updateForChatbot(ctx.chatbot.id, existing, {
          text,
        });
        return existing;
      }
      const document = await this.knowledge.createForChatbot(ctx.chatbot.id, {
        sourceType: KbDocumentSourceType.PASTE,
        title: OWNER_NOTES_TITLE,
        text,
        tags: ['onboarding', 'owner-notes', 'working-copy'],
      } as never);
      const fresh = (await this.drafts.findById(draft.id)) ?? draft;
      await this.drafts.update(fresh, {
        source: { ...fresh.source, workingNotesDocumentId: document.id },
      });
      return document.id;
    } catch (error) {
      this.logger.warn(
        `Working notes not written for chatbot ${ctx.chatbot.id}: ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
      return existing;
    }
  }

  // ── passages waiting for Apply (Good Bots phase 2) ─────────────────────

  /**
   * A passage the copilot adds to a live bot: kept out of what people get, put on this working
   * copy's pending list (so "Your version" answers from it), and made live by Apply.
   */
  async addWaitingPassage(
    ctx: WorkingCopyContext,
    userId: number,
    input: { text: string; chapterId?: string | null; byFact?: boolean },
    options: BookChangeOptions = {},
  ) {
    if (!ctx.live || !this.book) {
      throw new ConflictException({
        errorCode: 'not_live',
        message:
          'This good bot isn’t live yet, so your changes already apply as you make them.',
      });
    }
    const result = await this.book.addWaitingChunk(
      ctx.chatbot.id,
      userId,
      input,
      options,
    );
    await this.drafts.addPendingDocument(ctx.draft.id, result.documentId);
    return result;
  }

  /**
   * Discard one waiting passage: it never goes live. Once none waits, the waiting source leaves
   * the pending list, so nothing is shown as waiting.
   */
  async discardWaitingPassage(
    ctx: WorkingCopyContext,
    userId: number,
    chunkId: string,
  ): Promise<void> {
    if (!this.book) {
      throw new ServiceUnavailableException({
        errorCode: 'book_unavailable',
        message:
          "Couldn't change the knowledge right now. Try again in a minute.",
      });
    }
    const { documentId, remaining } = await this.book.discardWaitingChunk(
      ctx.chatbot.id,
      userId,
      chunkId,
    );
    if (!remaining) {
      await this.drafts.removePendingDocuments(ctx.draft.id, [documentId]);
    }
  }

  /** Whether a reorganise holds the book: waiting passages then wait for it to finish (P9). */
  private async bookLocked(chatbotId: string): Promise<boolean> {
    if (!this.book) return false;
    return this.book.assertUnlocked(chatbotId).then(
      () => false,
      () => true,
    );
  }

  // ── going live and Apply ───────────────────────────────────────────────

  /** After the first publish: the working copy agrees with live from here on. */
  async markLive(draftId: string): Promise<void> {
    const ctx = await this.forDraft(draftId);
    const live = await this.liveValues(ctx.chatbot, ctx.draft);
    await this.drafts.markLive(draftId, baseOf(live));
  }

  /**
   * Good Bots phase 2: the pending changes whose value the field already had on the live bot since
   * it went live (an Undo or a Restore puts one back), read from the change history. Such a value
   * went through Apply's safety check before, so putting it back is a fix, free at $0.
   */
  private async alreadyLive(
    ctx: WorkingCopyContext,
    changes: { field: string; working: unknown }[],
  ): Promise<Set<string>> {
    const fixes = new Set<string>();
    if (!changes.length) return fixes;
    try {
      const rows: { field: string; before: unknown; after: unknown }[] =
        await this.chatbotDocuments.manager.query(
          `SELECT field, before, after FROM assistant_change_events
            WHERE "chatbotId" = $1 AND area = 'setting' AND state = 'live'
              AND field = ANY($2)
              AND ($3::timestamptz IS NULL OR at >= $3)`,
          [
            ctx.chatbot.id,
            changes.map((c) => c.field),
            ctx.draft.liveAt ?? null,
          ],
        );
      for (const change of changes) {
        const wanted = fieldVersion(change.working);
        const seen = rows.some(
          (row) =>
            row.field === change.field &&
            (fieldVersion(row.after) === wanted ||
              fieldVersion(row.before) === wanted),
        );
        if (seen) fixes.add(change.field);
      }
    } catch (error) {
      // No history to read: nothing counts as a fix, so the $0 rule stays as strict as before.
      this.logger.warn(
        `Could not read the change history for ${ctx.chatbot.id}: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
    return fixes;
  }

  /**
   * Apply: publish the pending working-copy changes to the live chatbot.
   *
   * 1. Every pending value is parsed as the live side will store it; one invalid value refuses the
   *    whole Apply (400 with the field) before anything is written.
   * 2. At $0 the safety-relevant fields are not applied (`credits_required` each); the rest are.
   *    Good Bots phase 2: fixing a live bot stays free. A value the field already had on the live
   *    bot (an Undo, a Restore) is applied at $0 too, and Ally pays for its safety check.
   * 3. The safety check runs once, only when a safety-relevant field is applied, and fails closed:
   *    refused (422 `safety_conflict`) or not checked (503 `check_unavailable`) writes nothing.
   * 4. The fields are written; the merge base moves to the values written.
   */
  async apply(ctx: WorkingCopyContext, only?: string[]) {
    if (!ctx.live) {
      throw new ConflictException({
        errorCode: 'not_live',
        message:
          'This good bot isn’t live yet, so your changes already apply as you make them.',
      });
    }
    const synced = await this.sync(ctx);
    let draft = synced.draft;
    const all = await this.diff(draft, synced.live, synced);
    const chosen = all.filter((c) => !only?.length || only.includes(c.field));
    // Good Bots phase 1: each change is checked for the person pressing Apply, against what people
    // get now. A loosening (a safety rule switched off, say) stays waiting for an owner.
    const notApplied: { field: string; errorCode: string }[] = [];
    const changes = chosen.filter((change) => {
      const def = configField(change.field);
      const rule = def
        ? safetyWriteRule({
            field: def,
            live: ctx.live,
            isOwner: isOwner(ctx),
            current: change.live,
            next: change.working,
            actor: ChangeActor.PERSON,
            confirmedBy: 'apply',
          })
        : null;
      if (rule) notApplied.push({ field: change.field, errorCode: rule });
      return !rule;
    });
    // Good Bots phase 2: waiting passages move into the book, which a reorganise holds (P9). They
    // keep waiting, and so do the sources beside them, until it finishes.
    const sources = changes.find((c) => c.field === SOURCES_FIELD);
    if (
      sources &&
      hasWaitingPassages(sources) &&
      (await this.bookLocked(ctx.chatbot.id))
    ) {
      changes.splice(changes.indexOf(sources), 1);
      notApplied.push({ field: SOURCES_FIELD, errorCode: 'book_regrouping' });
    }
    if (!changes.length) {
      return {
        applied: [] as string[],
        notApplied,
        warnings: [] as { field: string; message: string }[],
        liveVersion: fieldVersion(synced.live),
        pending: notApplied.length ? all : ([] as PendingChange[]),
      };
    }

    // AF3-L: a live bot publishes only what its behaviour diff checked.
    await this.releaseGate?.before(ctx);

    // 1. Parse everything first.
    for (const change of changes) {
      if (change.field === 'exactAnswers') {
        try {
          parseExactAnswers(change.working);
        } catch (error) {
          if (error instanceof ExactAnswersInvalid) {
            throw new BadRequestException({
              errorCode: 'invalid_value',
              message: error.message,
              details: { field: change.field },
            });
          }
          throw error;
        }
        continue;
      }
      if (change.field === 'pageLook') {
        // TE1 findings (#10): an unset look is never published, so it never blocks Publish.
        if (change.working == null) continue;
        try {
          parsePageLook(change.working);
        } catch (error) {
          if (error instanceof PageLookInvalid) {
            throw new BadRequestException({
              errorCode: 'invalid_value',
              message: error.message,
              details: { field: change.field },
            });
          }
          throw error;
        }
        continue;
      }
      const name = HOME_WRITES[change.field as StagedField];
      if (!name) continue;
      try {
        homeField(name)!.parse(change.working);
      } catch (error) {
        if (error instanceof HomeFieldInvalid) {
          throw new BadRequestException({
            errorCode: 'invalid_value',
            message: error.message,
            details: { field: change.field },
          });
        }
        throw error;
      }
    }

    // 2. Credits.
    const builder = ctx.chatbot.createdBy ?? null;
    const hasCredits = this.credits
      ? await this.credits.creditsAvailable(builder)
      : true;
    let toApply = changes;
    if (!hasCredits) {
      const fixes = await this.alreadyLive(
        ctx,
        changes.filter((c) => c.safetyRelevant),
      );
      toApply = changes.filter((c) => !c.safetyRelevant || fixes.has(c.field));
      for (const c of changes.filter(
        (c) => c.safetyRelevant && !fixes.has(c.field),
      )) {
        notApplied.push({ field: c.field, errorCode: CREDITS_REQUIRED });
      }
    }

    // 2b. Good Bots phase 1: a merged lever applies whole or not at all. A part held back (by the
    // owner rule or credits) holds back its other parts, so people never get half a choice.
    toApply = holdWholeLevers(toApply, notApplied);

    // 3. The safety check, failing closed.
    const safetyChanges = toApply.filter((c) => c.safetyRelevant);
    let warnings: { field: string; message: string }[] = [];
    if (safetyChanges.length) {
      const result = await this.safety
        .check({
          chatbotId: ctx.chatbot.id,
          draftId: draft.id,
          // At $0 only values that were live before reach the check: Ally pays for it.
          builderUserId: hasCredits ? builder : null,
          safetyPackId: draft.draftConfig.safetyPackId ?? null,
          changes: safetyChanges.map((c) => ({
            field: c.field,
            live: c.live,
            working: c.working,
          })),
        })
        .catch(() => null);
      if (!result || !result.ok) {
        const body = {
          errorCode:
            result && !result.ok ? result.errorCode : 'check_unavailable',
          message:
            result && !result.ok
              ? result.message
              : "Couldn't check this right now. Try again in a minute.",
          details: { field: result && !result.ok ? result.field : null },
        };
        throw body.errorCode === 'safety_conflict'
          ? new UnprocessableEntityException(body)
          : new ServiceUnavailableException(body);
      }
      warnings = result.warnings;
    }

    // 4. Write.
    const applied: string[] = [];
    const passages: string[] = [];
    for (const change of toApply) {
      try {
        await this.write(ctx.chatbot, draft, change, passages);
        applied.push(change.field);
      } catch (error) {
        if (
          change.field === SOURCES_FIELD &&
          error instanceof ConflictException
        ) {
          // A reorganise started since the check above: the passages (and sources) keep waiting.
          notApplied.push({
            field: SOURCES_FIELD,
            errorCode: 'book_regrouping',
          });
          continue;
        }
        if (error instanceof SafetyLockedError) {
          throw new BadRequestException({
            errorCode: 'safety_locked',
            message: error.message,
            details: { field: change.field, applied },
          });
        }
        throw error;
      }
    }
    // The merge base follows what was written.
    const freshChatbot =
      (await this.chatbots.findOne({ where: { id: ctx.chatbot.id } })) ??
      ctx.chatbot;
    draft = (await this.drafts.findById(draft.id)) ?? draft;
    const after = await this.liveValues(freshChatbot, draft);
    const base = { ...(draft.liveBase ?? {}) };
    for (const field of applied) {
      if (field !== SOURCES_FIELD && field !== MEDIA_FIELD) {
        base[field] = fieldVersion(after[field as StagedField]);
      }
    }
    const source = { ...draft.source };
    if (applied.includes(SOURCES_FIELD)) {
      await this.drafts.removePendingDocuments(
        draft.id,
        synced.draft.source?.pendingDocumentIds ?? [],
      );
      // Good Bots phase 2: a passage the copilot added while this Apply ran still waits.
      const still = await this.book?.waitingPassages(ctx.chatbot.id);
      if (still?.documentId && still.count > 0) {
        await this.drafts.addPendingDocument(draft.id, still.documentId);
      }
      draft = (await this.drafts.findById(draft.id)) ?? draft;
      source.pendingDocumentIds = draft.source?.pendingDocumentIds ?? [];
      source.factsStaged = false;
    }
    draft = await this.drafts.update(draft, { liveBase: base, source });
    const remaining = await this.diff(
      draft,
      after,
      mergeWithLive(workingValues(draft.draftConfig), after, base),
    );
    if (applied.length) await this.releaseGate?.after(ctx, applied);
    if (applied.length) {
      this.emitter?.emit(ASSISTANT_CHANGES_APPLIED, {
        chatbotId: ctx.chatbot.id,
        fields: applied,
        ...(passages.length ? { passages } : {}),
      });
    }
    return {
      applied,
      notApplied,
      warnings,
      liveVersion: fieldVersion(after),
      pending: remaining,
    };
  }

  /** One pending change onto the live chatbot. `passages` collects the waiting passages made live. */
  private async write(
    chatbot: Chatbot,
    draft: BotDraftEntity,
    change: PendingChange,
    passages: string[] = [],
  ): Promise<void> {
    const field = change.field;
    const home = HOME_WRITES[field as StagedField];
    if (home) {
      await this.home.saveField(
        chatbot.id,
        {
          field: home,
          value: change.working,
          version: change.liveVersion,
        },
        { checked: true },
      );
      return;
    }
    if (field === 'languages') {
      const languages = change.working as string[];
      const fresh =
        (await this.chatbots.findOne({ where: { id: chatbot.id } })) ?? chatbot;
      await this.chatbots.update({ id: chatbot.id }, {
        persona: {
          ...(fresh.persona ?? {}),
          defaultLanguage: languages[0] ?? 'en',
          languages,
        },
        // Stage 5: the live chatbot replies only in its enabled languages.
        settings: {
          ...(fresh.settings ?? {}),
          ...enabledLanguagesPatch(languages),
        },
      } as never);
      if (await this.pages.findForChatbot(chatbot.id)) {
        const view = await this.pages.view(fresh);
        await this.home.saveField(
          chatbot.id,
          {
            field: 'language',
            value: pageLanguage(languages),
            version: fieldVersion(view.settings.language),
          },
          { record: false, checked: true },
        );
      }
      return;
    }
    if (field === 'exactAnswers') {
      if (!this.exactAnswers) return;
      await this.exactAnswers.replace(
        chatbot.id,
        change.working,
        Number(ExecutionManager.getUserId() ?? 0) || null,
      );
      // RX1 B3: and searchable, as their own document (never Owner notes).
      const id = await this.publisher.ownerAnswers(draft, {
        exactAnswers: change.working as BotDraft['exactAnswers'],
      });
      if (id !== (draft.source?.answersDocumentId ?? null)) {
        const fresh = (await this.drafts.findById(draft.id)) ?? draft;
        await this.drafts.update(fresh, {
          source: { ...fresh.source, answersDocumentId: id },
        });
      }
      return;
    }
    if (field === 'recipe') {
      // Unset (or the recipe off): the live recipe stays as it is.
      if (change.working == null) return;
      const fresh =
        (await this.chatbots.findOne({ where: { id: chatbot.id } })) ?? chatbot;
      // Lenient: a model taken off Ally's list since it was staged falls back to the default;
      // the live safety models, embedding and conversion are always kept.
      const next = RecipeViewService.merge(
        (fresh as { recipe?: unknown }).recipe,
        change.working,
      );
      await this.chatbots.update({ id: chatbot.id }, { recipe: next } as never);
      this.routerSettings?.forget(chatbot.id);
      return;
    }
    if (field === 'pendingParts') {
      const parts = change.working as PendingPart[];
      if (!parts?.length) return;
      if (!this.pendingPartsWriter) {
        throw new BadRequestException({
          errorCode: 'shelf_off',
          message: 'Parts from the shelf can’t be published right now.',
        });
      }
      await this.pendingPartsWriter(chatbot, parts);
      // Written: nothing waits any more.
      const fresh = (await this.drafts.findById(draft.id)) ?? draft;
      await this.drafts.update(fresh, {
        draftConfig: { ...fresh.draftConfig, pendingParts: [] },
      } as never);
      return;
    }
    if (field === 'pageLook') {
      // TE1 findings (#10): an unset look leaves the live look as it is.
      if (change.working == null) return;
      // CP1: the same checks as saving the look directly (readable colour, images, media).
      await this.pages.saveLook(chatbot, parsePageLook(change.working));
      return;
    }
    if (field === 'extraNever') {
      const fresh =
        (await this.chatbots.findOne({ where: { id: chatbot.id } })) ?? chatbot;
      await this.chatbots.update({ id: chatbot.id }, {
        rules: { ...(fresh.rules ?? {}), never: change.working as string[] },
      } as never);
      return;
    }
    if (field === 'packRules') {
      const fresh =
        (await this.chatbots.findOne({ where: { id: chatbot.id } })) ?? chatbot;
      await this.chatbots.update({ id: chatbot.id }, {
        rules: {
          ...(fresh.rules ?? {}),
          packRules: change.working as Chatbot['rules']['packRules'],
        },
      } as never);
      return;
    }
    if (field === 'ownerNotes') {
      const id = await this.publisher.ownerNotes(draft, {
        ownerNotes: String(change.working ?? ''),
      });
      if (id !== (draft.source?.ownerNotesDocumentId ?? null)) {
        const fresh = (await this.drafts.findById(draft.id)) ?? draft;
        await this.drafts.update(fresh, {
          source: { ...fresh.source, ownerNotesDocumentId: id },
        });
      }
      return;
    }
    if (field === MEDIA_FIELD) {
      await publishMedia(this.chatbotDocuments.manager, chatbot.id);
      return;
    }
    if (field === SOURCES_FIELD) {
      // Good Bots phase 2: the waiting source is never attached; its passages move into the
      // book's "typed by hand" source. First, so a refusal (a reorganise) attaches nothing.
      const pending = draft.source?.pendingDocumentIds ?? [];
      const waiting = new Set(
        pending.length
          ? (
              (await this.chatbotDocuments.manager.query(
                `SELECT d.id FROM kb_documents d
                  WHERE d.id = ANY($1) AND ${isWaitingPassages('d')}`,
                [pending],
              )) as { id: string }[]
            ).map((r) => r.id)
          : [],
      );
      if (waiting.size && this.book) {
        const published = await this.book.publishWaiting(chatbot.id);
        passages.push(...published.chunkIds);
      }
      for (const documentId of pending) {
        if (waiting.has(documentId)) continue;
        await this.drafts.attachDocument(draft, documentId);
      }
      if (draft.source?.factsStaged) {
        await this.publisher.learnedFacts(draft);
      }
    }
  }
}

/** The pending sources change carries passages waiting for Apply (Good Bots phase 2). */
function hasWaitingPassages(change: PendingChange): boolean {
  return (
    Array.isArray(change.working) &&
    change.working.some(
      (w) => Number((w as { passages?: number })?.passages ?? 0) > 0,
    )
  );
}

/** A working copy made from a chatbot that has none: the live chatbot, field for field. */
export function configFromLive(
  chatbot: Chatbot,
  live: Record<StagedField, unknown>,
): BotDraft {
  const config = BotDraftService.defaultDraft(
    String(live.name || chatbot.name),
  );
  return {
    ...config,
    ...(live as unknown as Partial<BotDraft>),
    assistantName: String(live.assistantName || config.assistantName),
    tone: String(live.tone || config.tone) as BotDraft['tone'],
    safetyPackId: (chatbot.safetyPack ??
      config.safetyPackId) as BotDraft['safetyPackId'],
  };
}

export function baseOf(live: Record<StagedField, unknown>) {
  const base: Record<string, string> = {};
  for (const field of STAGED_FIELDS) base[field] = fieldVersion(live[field]);
  return base;
}

/** Refusal code for a part held back because another part of its lever was. */
const LEVER_HELD = 'lever_held';

/**
 * The changes to apply once every lever with a part in `notApplied` is held back whole; each part
 * held this way is added to `notApplied` as `lever_held`.
 */
function holdWholeLevers<T extends { field: string }>(
  toApply: T[],
  notApplied: { field: string; errorCode: string }[],
): T[] {
  const held = new Set(
    notApplied.map((n) => familyOf(n.field)?.main).filter(Boolean),
  );
  if (!held.size) return toApply;
  return toApply.filter((change) => {
    const lever = familyOf(change.field)?.main;
    if (!lever || !held.has(lever)) return true;
    notApplied.push({ field: change.field, errorCode: LEVER_HELD });
    return false;
  });
}
