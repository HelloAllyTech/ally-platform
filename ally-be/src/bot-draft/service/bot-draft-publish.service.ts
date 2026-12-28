import { assertCareTeamPageAccess } from '../../chatbot/care-team/care-team-access';
import { careTeamCheck } from '../../chatbot/care-team/care-team';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { afterGoLive, assertMayGoLive } from '../../chatbot/service/go-live';
import {
  CHATBOT_ACTIVITY,
  type ChatbotActivityEvent,
} from '../../chatbot/type/chatbot-activity';
import { LedgerService } from '../../billing/service/ledger.service';
import { ListOwnerService } from '../../chatbot/lists/list-owner.service';
import { realName } from '../name-placeholders';
import {
  BadRequestException,
  NotFoundException,
  ConflictException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SWITCHES, switchOn } from '../../chatbot/safety/switches';
import { builderWritten } from '../templates/ally-own-texts';
import {
  JUDGED_OWNER_TEXT_FIELDS,
  SAFETY_APPLY_CHECK,
  type SafetyApplyCheck,
} from '../working-copy/safety-apply-check';
import { workingValues } from '../working-copy/staged-fields';
import { prechatFor } from '../../chatbot/bot-page/prechat-minors';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { BotPageAccessService } from '../../chatbot/bot-page/bot-page-access.service';
import { BotPageService } from '../../chatbot/bot-page/bot-page.service';
import { Chatbot } from '../../chatbot/entity/chatbot.entity';
import {
  BotPageAccess,
  BotPageAccessKind,
  BotPageStatus,
} from '../../chatbot/enum/bot-page.enum';
import {
  ChatbotAccessMode,
  ChatbotMemberRole,
  ChatbotStatus,
} from '../../chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';
import { ChatbotSettingsService } from '../../chatbot/service/chatbot-settings.service';
import {
  DEFAULT_BOT_PAGE_LIMITS,
  type BotPageLanguage,
} from '../../chatbot/type/bot-page.type';
import { KbDocumentSourceType } from '../../knowledge-base/enum/knowledge-base.enum';
import { KnowledgeBaseService } from '../../knowledge-base/service/knowledge-base.service';
import { LoggerService } from '../../logger/logger.service';
import type { PublishBotDraftDto } from '../dto/bot-draft.dto';
import { BotDraftEntity } from '../entity/bot-draft.entity';
import {
  BotDraftActor,
  BotDraftStatus,
  BotDraftStep,
  PurposeId,
  purposeOf,
} from '../enum/bot-draft.enum';
import { packFor } from '../safety-pack/safety-packs';
import { GoLiveGateService } from '../../chatbot/safety/go-live-gate.service';
import { testableLanguages } from '../../chatbot/safety/go-live-gate';
import type { BotDraft, DraftEvent } from '../type/bot-draft.type';
import { BotDraftEventsService } from './bot-draft-events.service';
import { BotDraftService } from './bot-draft.service';
import {
  LEARNED_FACTS_CHANGED,
  LEARNED_FACTS_TAG,
  LEARNED_FACTS_TITLE,
  learnedFactsText,
  type LearnedFactsChanged,
} from './learned-facts-document';
import {
  OWNER_ANSWERS_TAG,
  OWNER_ANSWERS_TITLE,
  ownerAnswersText,
} from './owner-answers-document';
import { packRulesOf } from '../safety-pack/owner-rules';
import { ChatbotExactAnswersService } from '../../chatbot/exact-answers/chatbot-exact-answers.service';
import { exactAnswersOf, isLiveDraft } from '../working-copy/staged-fields';

export const OWNER_NOTES_TITLE = 'Owner notes';

export interface PublishResult {
  chatbotId: string;
  slug: string;
  link: string;
  access: BotPageAccess;
  /** TF1 S2: what is set aside for its customers' replies, and whether going live added it. */
  budget?: { setAsideUsd: number; added: boolean } | null;
}

/**
 * Publish a draft (chunk 20a): the chatbot, its settings and its bot page, written through the
 * same services the dashboard uses (12b's `BotPageService` and `BotPageAccessService`), so a
 * published draft is indistinguishable from a bot set up by hand.
 *
 * Idempotent and keyed by the draft: publishing again converges the same chatbot, the same page
 * and the same access list. Nothing is duplicated, and a second publish after a failure part-way
 * finishes the job.
 */
@Injectable()
export class BotDraftPublishService {
  private readonly logger = LoggerService.getInstance(
    BotDraftPublishService.name,
  );

  constructor(
    private readonly drafts: BotDraftService,
    private readonly events: BotDraftEventsService,
    private readonly access: ChatbotAccessService,
    private readonly settings: ChatbotSettingsService,
    private readonly botPages: BotPageService,
    private readonly pageAccess: BotPageAccessService,
    private readonly knowledge: KnowledgeBaseService,
    @InjectRepository(Chatbot)
    private readonly chatbots: Repository<Chatbot>,
    // Stage 4: the go-live gate (D10), on publish like every other path. Optional for specs.
    @Optional() private readonly goLive?: GoLiveGateService,
    // Q4 B10: "Bring in customers" gets its Callback requests list on publish.
    @Optional() private readonly lists?: ListOwnerService,
    // TF1 S2: a starting budget, so a live assistant can answer. Optional for specs.
    @Optional() private readonly ledger?: LedgerService,
    // TF1 round 2: going live, for the assistant's History. Optional for specs.
    @Optional() private readonly emitter?: EventEmitter2,
    // OX1 §3: exact answers go live with the rest. Optional for specs.
    @Optional() private readonly exactAnswers?: ChatbotExactAnswersService,
    // Good Bots phase 2: Apply's owner-text check, run at a first go-live too.
    @Optional()
    @Inject(SAFETY_APPLY_CHECK)
    private readonly safety?: SafetyApplyCheck,
    @Optional() private readonly config?: ConfigService,
  ) {}

  /**
   * Good Bots phase 2: until now the owner-text check ran only when a live bot's changes were
   * applied, so everything written before the first go-live went live unchecked. At a first
   * go-live (behind `ASSISTANT_GO_LIVE_OWNER_TEXT_CHECK_ENABLED`) every owner text it starts with
   * is checked as a new change, failing closed like Apply: refused is 422 `safety_conflict`, not
   * checked is 503 `check_unavailable`, and nothing is written either way.
   */
  private async assertOwnerTextsSafe(
    draft: BotDraftEntity,
    chatbot: Chatbot,
    config: BotDraft,
  ): Promise<void> {
    if (!this.safety) return;
    if (!switchOn(this.config, SWITCHES.goLiveOwnerTextCheck)) {
      return;
    }
    const first =
      !draft.liveAt &&
      draft.status !== BotDraftStatus.PUBLISHED &&
      chatbot.status === ChatbotStatus.DRAFT;
    if (!first) return;
    const values = workingValues(config);
    // The check reads what the builder wrote. A text that is exactly one of Ally's own template
    // texts (the instructions, rules and decline line a template installs) is Ally's, reviewed
    // with the template, and is not sent; one the builder changed or added to is.
    const names = [config.name, config.assistantName, chatbot.name].filter(
      (n): n is string => typeof n === 'string' && Boolean(n.trim()),
    );
    const changes = Object.entries(values)
      .filter(([field]) => JUDGED_OWNER_TEXT_FIELDS.has(field))
      .map(([field, value]) => [field, builderWritten(value, names)] as const)
      .filter(([, value]) =>
        Array.isArray(value) ? value.length > 0 : Boolean(value),
      )
      .map(([field, working]) => ({ field, live: null, working }));
    if (!changes.length) return;
    const result = await this.safety
      .check({
        chatbotId: chatbot.id,
        draftId: draft.id,
        builderUserId: chatbot.createdBy ?? null,
        safetyPackId: config.safetyPackId ?? null,
        changes,
      })
      .catch(() => null);
    if (result?.ok) return;
    const body = {
      errorCode: result && !result.ok ? result.errorCode : 'check_unavailable',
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

  async publish(
    draft: BotDraftEntity,
    dto: PublishBotDraftDto,
  ): Promise<PublishResult> {
    // The old onboarding walked READING → … → SHARE and publish waited for SHARE. Create and Build
    // never walks those steps (a templated or form-built draft stays at `learned`), so with the
    // go-live gate enforced (D10) the gate below is the readiness check and the step is not read.
    // With ASSISTANT_GO_LIVE_GATE_ENABLED=false (or no gate service) the old rule holds.
    if (
      !this.goLive?.enforced?.() &&
      draft.step !== BotDraftStep.SHARE &&
      draft.step !== BotDraftStep.PUBLISHED
    ) {
      throw new ConflictException({
        errorCode: 'not_ready',
        message: 'Finish building your good bot before you publish it.',
      });
    }
    if (draft.status === BotDraftStatus.ABANDONED || !draft.chatbotId) {
      throw new ConflictException('That setup was not found.');
    }
    const { chatbot } = await this.access.assert(
      draft.chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    // A draft the new flow built may lack fields the old steps always filled: defaults, so nothing
    // below throws part-way and leaves the chatbot live without its page.
    const config = publishableConfig(draft.draftConfig, chatbot.name);
    // FX2 R4: the one go-live (the gate, read as the chatbot will be once the draft's purpose is
    // written, then the plan's publish limit), refused before anything is written.
    const goLiveParts = {
      gate: this.goLive,
      ledger: this.ledger,
      logger: this.logger,
    };
    await assertMayGoLive(goLiveParts, chatbot.id, {
      purpose: purposeOf(config),
      // FX21 TA-14: as written below; the builder's own words count as a purpose.
      purposeNote: config.purposeNote?.trim() || null,
      // UX2: every language it will reply in must pass, as ticked in the working copy.
      languages: config.languages ?? null,
      // MD1 (G2): a care-team assistant's page access is part of its gate.
      ...(careTeamCheck(config.safetyPackId, 'care.go_live')
        ? { pageAccess: dto.access ?? null }
        : {}),
    });
    // Refused before anything is written, so a refusal never leaves half a publish.
    const botSettings = await this.settings.getForChatbot(chatbot);
    // SV3-13 (E-19): every Turn on sends "invite"; a page the owner already opened to anyone with
    // the link (on Share, while the platform allows it) stays so, never reset without a word.
    const pageAccess = keptPageAccess(
      dto.access as BotPageAccess,
      (await this.botPages.findForChatbot(chatbot.id))?.access ?? null,
      botSettings.botPagePublicAllowed,
    );
    // MD1 (P1, P2, G2): a care-team assistant goes live organisation-only, or not at all.
    assertCareTeamPageAccess(config.safetyPackId, pageAccess);
    await this.assertOwnerTextsSafe(draft, chatbot, config);

    if (
      pageAccess === BotPageAccess.PUBLIC &&
      !botSettings.botPagePublicAllowed
    ) {
      throw new BadRequestException(
        'Public links are turned off for now. Choose organisation or specific people.',
      );
    }
    const emails = unique(
      (dto.emails ?? []).map((e) => e.trim().toLowerCase()),
    );
    let organisationIds = unique(dto.organisationIds ?? []);
    if (pageAccess === BotPageAccess.ORGANISATION && !organisationIds.length) {
      const own = ExecutionManager.getTenantId();
      if (own) organisationIds = [String(own)];
    }

    const pack = packFor(chatbot.safetyPack ?? config.safetyPackId);
    // D4: invite only means the chatbot's own access list ("Who may chat", listed mode) on every
    // channel; the web page's invite gate reads that list too. An empty list is allowed: nobody can
    // chat until the owner adds people.
    const updated = await this.updateChatbot(
      chatbot,
      config,
      draft,
      ChatbotStatus.LIVE,
      pageAccess === BotPageAccess.INVITE
        ? ChatbotAccessMode.LISTED
        : undefined,
    );
    await this.settings.updateChatbotSettings(
      { id: chatbot.id, safetyPack: updated.safetyPack },
      {
        ...(chatbot.settings ?? {}),
        ...(config.declineText.trim()
          ? { declineText: config.declineText.trim() }
          : {}),
        ...(pack?.requiredSettings.crisisClassifierEnabled
          ? { crisisClassifierEnabled: true }
          : {}),
        // Stage 5: the live chatbot replies only in its enabled languages.
        ...enabledLanguagesPatch(config.languages),
      },
    );
    await this.callbackListFor(updated, config);
    const ownerNotesDocumentId = await this.ownerNotes(draft, config);
    await this.exactAnswersOf(chatbot.id, config);
    const answersDocumentId = await this.ownerAnswers(draft, config);
    const learnedFactsDocumentId = await this.learnedFacts(draft);

    const existing = await this.botPages.findForChatbot(chatbot.id);
    // Onboarding may have created the page early, off, to hold the logo it found (chunk 20d), while
    // the draft was still named after the site's domain. Until the first publish its link isn't
    // anyone's yet, so it is suggested again from the assistant's final name.
    const unclaimed =
      existing &&
      existing.status === BotPageStatus.OFF &&
      draft.status !== BotDraftStatus.PUBLISHED;
    const slug =
      existing && !unclaimed
        ? existing.slug
        : unclaimed
          ? await this.botPages.suggestSlug(updated)
          : (await this.botPages.view(updated)).slug;
    const view = await this.botPages.save(updated, {
      status: BotPageStatus.ON,
      slug,
      access: pageAccess,
      settings: {
        branding: {
          ...config.branding,
          // The logo is the page's stored image (`settings.brand.logo`, chunk 20d), never the
          // site's own URL: the page must not hotlink it.
          logoUrl: null,
          title: realName(
            config.branding.title,
            realName(config.name, updated.name),
          ),
          assistantName: realName(
            config.branding.assistantName,
            realName(config.assistantName, updated.name),
          ),
        },
        suggestedQuestions: config.suggestedQuestions,
        // Young people (Q3-fast Part 1): no name or contact questions before the chat.
        prechat: prechatFor(config.prechat, config.safetyPackId),
        limits: existing?.settings?.limits ?? DEFAULT_BOT_PAGE_LIMITS,
        language: pageLanguage(config.languages),
      } as never,
    });
    const page = await this.botPages.findForChatbot(chatbot.id);
    if (page) {
      await this.pageAccess.add(page.id, [
        ...emails.map((value) => ({ kind: BotPageAccessKind.EMAIL, value })),
        ...organisationIds.map((value) => ({
          kind: BotPageAccessKind.ORGANISATION,
          value,
        })),
      ]);
    }

    const event: DraftEvent = {
      id: randomUUID(),
      at: new Date().toISOString(),
      actor: BotDraftActor.OWNER,
      kind: 'publish',
      summary: `Published at ${view.slug} (${pageAccess})`,
    };
    const fresh = (await this.drafts.findById(draft.id)) ?? draft;
    const saved = await this.drafts.update(
      fresh,
      {
        status: BotDraftStatus.PUBLISHED,
        step: BotDraftStep.PUBLISHED,
        source: {
          ...fresh.source,
          ownerNotesDocumentId,
          learnedFactsDocumentId,
          answersDocumentId,
        },
        draftConfig: {
          ...fresh.draftConfig,
          access: { mode: pageAccess, emails, organisationIds },
        },
      },
      [event],
    );
    await this.events.publish(draft.id, {
      type: 'published',
      link: view.link,
      slug: view.slug,
      version: saved.version,
    });
    // Counts only: no addresses in the log.
    this.logger.info(
      `Draft ${draft.id} published as chatbot ${chatbot.id} (${pageAccess}, ${emails.length} emails, ${organisationIds.length} organisations)`,
    );
    // FX2 R4: included seats (owners, then editors, then invitees) and the starting budget.
    const budget = await afterGoLive(
      goLiveParts,
      chatbot.id,
      Number(ExecutionManager.getUserId() ?? 0) || null,
    );
    if (chatbot.status !== ChatbotStatus.LIVE) {
      this.emitter?.emit(CHATBOT_ACTIVITY, {
        chatbotId: chatbot.id,
        field: 'status',
        before: chatbot.status ?? null,
        after: ChatbotStatus.LIVE,
        userId: Number(ExecutionManager.getUserId() ?? 0) || null,
      } satisfies ChatbotActivityEvent);
    }
    return {
      chatbotId: chatbot.id,
      slug: view.slug,
      link: view.link,
      access: pageAccess,
      ...(budget ? { budget } : {}),
    };
  }

  /**
   * The draft's assistant on its chatbot, as publish writes it (persona, safety pack and rules,
   * settings, Owner notes), without going live or touching the page: the checkup (chunk 20a-2)
   * asks the assistant its questions before it's published. A DRAFT chatbot stays a draft.
   *
   * Only a bot that has never gone live is staged (the same test as `WorkingCopyService.isLive`,
   * written out here to keep the two services free of each other). Good Bots phase 1, read in
   * code: a check-up staged the draft whatever the bot's status, so on a live bot it published
   * the working copy's unapplied changes, past Apply and the owner rule. A live bot's check-up
   * asks the bot people get now; its working copy is tried through the test override instead.
   */
  async stage(draft: BotDraftEntity): Promise<void> {
    if (!draft.chatbotId) return;
    const { chatbot } = await this.access.assert(
      draft.chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    if (
      draft.liveAt ||
      draft.status === BotDraftStatus.PUBLISHED ||
      chatbot.status !== ChatbotStatus.DRAFT
    ) {
      return;
    }
    const config = publishableConfig(draft.draftConfig, chatbot.name);
    const pack = packFor(chatbot.safetyPack ?? config.safetyPackId);
    const updated = await this.updateChatbot(
      chatbot,
      config,
      draft,
      chatbot.status,
    );
    await this.settings.updateChatbotSettings(
      { id: chatbot.id, safetyPack: updated.safetyPack },
      {
        ...(chatbot.settings ?? {}),
        ...(config.declineText.trim()
          ? { declineText: config.declineText.trim() }
          : {}),
        ...(pack?.requiredSettings.crisisClassifierEnabled
          ? { crisisClassifierEnabled: true }
          : {}),
        // Stage 5: the live chatbot replies only in its enabled languages.
        ...enabledLanguagesPatch(config.languages),
      },
    );
    const ownerNotesDocumentId = await this.ownerNotes(draft, config);
    await this.exactAnswersOf(chatbot.id, config);
    const answersDocumentId = await this.ownerAnswers(draft, config);
    const learnedFactsDocumentId = await this.learnedFacts(draft);
    if (
      ownerNotesDocumentId !== (draft.source?.ownerNotesDocumentId ?? null) ||
      learnedFactsDocumentId !==
        (draft.source?.learnedFactsDocumentId ?? null) ||
      answersDocumentId !== (draft.source?.answersDocumentId ?? null)
    ) {
      const fresh = (await this.drafts.findById(draft.id)) ?? draft;
      await this.drafts.update(fresh, {
        source: {
          ...fresh.source,
          ownerNotesDocumentId,
          learnedFactsDocumentId,
          answersDocumentId,
        },
      });
    }
  }

  /**
   * "Bring in customers" takes people's details for the team (Q4 B10, BHIVE: a live customer asking
   * for a sales call was told "I can't pass your details"): on publish, an assistant with that
   * purpose and no Callback requests list gets one, with Add entries at Do it. An existing list is
   * left exactly as the owner set it. A failure leaves publishing as it was.
   */
  private async callbackListFor(chatbot: Chatbot, config: BotDraft) {
    if (config.purpose !== PurposeId.ENQUIRIES || !this.lists) return;
    try {
      const [has] = await this.chatbots.manager.query(
        `SELECT 1 FROM collections WHERE chatbot_id = $1 AND key = 'callback_requests' AND deleted_at IS NULL`,
        [chatbot.id],
      );
      if (has) return;
      const fresh = await this.chatbots.findOneByOrFail({ id: chatbot.id });
      await this.lists.install(fresh, 'callback_requests');
      await this.lists.setAbilities(chatbot.id, 'callback_requests', {
        create: 'do_it',
      });
    } catch (error) {
      this.logger.warn(
        `Callback requests list not added on publish for ${chatbot.id}: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
  }

  /** The chatbot as the draft describes it, with its safety pack and the owner's rules. */
  private async updateChatbot(
    chatbot: Chatbot,
    config: BotDraft,
    draft: BotDraftEntity,
    status: ChatbotStatus = ChatbotStatus.LIVE,
    accessMode?: ChatbotAccessMode,
  ): Promise<Chatbot> {
    // Q4 N1: never a placeholder ("unchanged") as the assistant's name.
    const name = realName(config.name, realName(chatbot.name, 'Your good bot'));
    const patch: Partial<Chatbot> = {
      name,
      persona: {
        ...(chatbot.persona ?? {}),
        displayName: realName(config.assistantName, name),
        systemPrompt: config.instructions,
        tone: config.tone,
        greeting: config.introduction,
        defaultLanguage: config.languages[0] ?? 'en',
        // RX1 E4: every language, as Apply writes them, so the live bot reads back what was published.
        languages: [...config.languages],
        // Book plan D1: who it serves, an interview essential; read into every reply's prompt.
        audience: config.audience?.trim() || undefined,
      },
      // How it answers is the bot's own setting (Settings, or the copilot), never the draft's:
      // a new chatbot starts at the column default (documents only), and staging or going live
      // keeps whatever the author chose since.
      // FX17 B: no pack here. The bot's row is the pack's one home, written when it is chosen
      // (setup, Settings, a template, a release); publishing never moves it.
      // Topics to avoid are set on the assistant itself (Make it yours, the home), so kept.
      rules: {
        ...(chatbot.rules ?? {}),
        never: config.extraNever,
        // GR1: the owner's changes to the pack's rules, as staged.
        ...(config.packRules ? { packRules: config.packRules as never } : {}),
        // Q4 A3: the owner's correction of the pack in setup, as the home records it.
        ...(config.packChange ? { packChange: config.packChange } : {}),
      },
      purpose: purposeOf(config),
      // The author's own words for what it's for, whatever the purpose: the interview asks for
      // them first and may set a purpose beside them (ally-ai adds them after the purpose's text).
      purposeNote: config.purposeNote?.trim() || null,
      status,
      ...(accessMode ? { accessMode } : {}),
      updatedBy: Number(ExecutionManager.getUserId() ?? 0) || null,
    } as Partial<Chatbot>;
    await this.chatbots.update({ id: chatbot.id }, patch as never);
    return { ...chatbot, ...patch } as Chatbot;
  }

  /** The owner's answers as a library document the assistant can cite: created once, then kept. */
  /** Write the "Owner notes" document from the draft's notes; also used by "Correct this". */
  /**
   * OX1 D4: the owner's notes after an answer they gave (Your answers, a template added to an
   * existing assistant). Before go-live they reach the assistant at once, as before; once it is
   * live they wait in the working copy for Publish changes.
   */
  async saveOwnerNotes(
    draft: BotDraftEntity,
    ownerNotes: string,
  ): Promise<{ staged: boolean }> {
    const config = { ...draft.draftConfig, ownerNotes };
    const saved = await this.drafts.update(draft, { draftConfig: config });
    const chatbot = draft.chatbotId
      ? await this.chatbots.findOne({ where: { id: draft.chatbotId } })
      : null;
    if (chatbot && isLiveDraft(saved, chatbot)) return { staged: true };
    const documentId = await this.ownerNotes(saved, config);
    if (documentId !== (saved.source?.ownerNotesDocumentId ?? null)) {
      await this.drafts.update(saved, {
        source: { ...saved.source, ownerNotesDocumentId: documentId },
      });
    }
    return { staged: false };
  }

  /** OX1 §3: the draft's exact answers onto the chatbot (publish, and the checkup's stage). */
  private async exactAnswersOf(
    chatbotId: string,
    config: Pick<BotDraft, 'exactAnswers'>,
  ): Promise<void> {
    if (!this.exactAnswers || config.exactAnswers === undefined) return;
    await this.exactAnswers.replace(
      chatbotId,
      exactAnswersOf(config.exactAnswers),
      Number(ExecutionManager.getUserId() ?? 0) || null,
    );
  }

  /**
   * RX1 B3: the exact answers as the "Your answers" document the assistant searches, written
   * wherever they reach the chatbot (publish, the checkup's stage, Publish changes). Returns the
   * document's id, or null once no answer is on (the document is removed). A draft that never had
   * exact answers leaves it alone. Never Owner notes: their text is the merge's live value.
   */
  async ownerAnswers(
    draft: BotDraftEntity,
    config: Pick<BotDraft, 'exactAnswers'>,
  ): Promise<string | null> {
    const existingId = draft.source?.answersDocumentId ?? null;
    if (config.exactAnswers === undefined || !draft.chatbotId) {
      return existingId;
    }
    const chatbotId = draft.chatbotId;
    const text = ownerAnswersText(exactAnswersOf(config.exactAnswers));
    if (!text) {
      if (existingId) {
        await this.knowledge
          .archiveForChatbot(chatbotId, existingId)
          .catch((error: unknown) => {
            if (!(error instanceof NotFoundException)) throw error;
          });
      }
      return null;
    }
    if (existingId) {
      try {
        await this.knowledge.updateForChatbot(chatbotId, existingId, { text });
        return existingId;
      } catch (error) {
        // Removed meanwhile (by hand, or no answers at a past write): written again below.
        if (
          !(error instanceof NotFoundException) &&
          !(error instanceof BadRequestException)
        ) {
          throw error;
        }
      }
    }
    const document = await this.knowledge.createForChatbot(chatbotId, {
      sourceType: KbDocumentSourceType.PASTE,
      title: OWNER_ANSWERS_TITLE,
      text,
      tags: ['onboarding', OWNER_ANSWERS_TAG],
    } as never);
    await this.drafts.addKnowledgeDocument(draft.id, document.id);
    await this.drafts.attachDocument(draft, document.id);
    return document.id;
  }

  async ownerNotes(
    draft: BotDraftEntity,
    config: Pick<BotDraft, 'ownerNotes'>,
  ): Promise<string | null> {
    const text = config.ownerNotes.trim();
    const existingId = draft.source?.ownerNotesDocumentId ?? null;
    if (!text) return existingId;
    if (existingId) {
      await this.knowledge.updateForChatbot(draft.chatbotId!, existingId, {
        text,
      });
      return existingId;
    }
    const document = await this.knowledge.createForChatbot(draft.chatbotId!, {
      sourceType: KbDocumentSourceType.PASTE,
      title: OWNER_NOTES_TITLE,
      text,
      tags: ['onboarding', 'owner-notes'],
    } as never);
    await this.drafts.addKnowledgeDocument(draft.id, document.id);
    await this.drafts.attachDocument(draft, document.id);
    return document.id;
  }

  /**
   * The facts setup learned, as a "What we learned" document of one passage each (Q3-fast
   * Part 2, fix 1), written where Owner notes are: before the checkup (`stage`) and at publish.
   * Afterwards it follows the draft (`onLearnedFactsChanged`). No facts, no document.
   */
  async learnedFacts(draft: BotDraftEntity): Promise<string | null> {
    const text = learnedFactsText(draft.learned?.facts ?? []);
    const existingId = draft.source?.learnedFactsDocumentId ?? null;
    if (!text) return existingId;
    if (existingId) {
      await this.knowledge.updateForChatbot(draft.chatbotId!, existingId, {
        text,
      });
      return existingId;
    }
    const document = await this.knowledge.createForChatbot(draft.chatbotId!, {
      sourceType: KbDocumentSourceType.PASTE,
      title: LEARNED_FACTS_TITLE,
      text,
      tags: ['onboarding', LEARNED_FACTS_TAG],
    } as never);
    await this.drafts.addKnowledgeDocument(draft.id, document.id);
    await this.drafts.attachDocument(draft, document.id);
    return document.id;
  }

  /** A saved draft's facts changed: the document follows (unchanged text is a no-op). */
  @OnEvent(LEARNED_FACTS_CHANGED, { async: true })
  async onLearnedFactsChanged(event: LearnedFactsChanged): Promise<void> {
    const text = learnedFactsText(event.facts);
    if (!text) return;
    const update = () =>
      this.knowledge.updateForChatbot(event.chatbotId, event.documentId, {
        text,
      });
    try {
      // A save outside a request (a background re-read) has no user: run as the owner.
      if (ExecutionManager.getUserId()) await update();
      else
        await ExecutionManager.runWithContext(
          async () => {
            ExecutionManager.setAuthContext(
              String(event.ownerUserId),
              event.tenantId ?? '',
            );
            await update();
          },
          { path: 'bot-draft-learned-facts' },
        );
    } catch (error) {
      this.logger.warn(
        `Could not update the learned facts for chatbot ${event.chatbotId}: ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
    }
  }
}

/**
 * The draft's config with every field publish reads present: a draft from Create and Build (a
 * template, the form) may never have been through the steps that filled them. Keeps every value
 * the draft has; only fills what is missing or of the wrong shape.
 */
export function publishableConfig(
  config: Partial<BotDraft> | null | undefined,
  fallbackName = 'Your good bot',
): BotDraft {
  const c = (config ?? {}) as Partial<BotDraft>;
  const base = BotDraftService.defaultDraft(
    typeof c.name === 'string' && c.name.trim() ? c.name : fallbackName,
  );
  const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);
  const list = <T>(v: unknown, d: T[]): T[] =>
    Array.isArray(v) ? (v as T[]) : d;
  const filled = (v: unknown, d: string) =>
    typeof v === 'string' && v.trim() ? v : d;
  const branding = { ...base.branding, ...(c.branding ?? {}) };
  return {
    ...base,
    ...c,
    name: filled(c.name, base.name),
    assistantName: filled(c.assistantName, base.assistantName),
    introduction: str(c.introduction, ''),
    instructions: str(c.instructions, ''),
    ownerNotes: str(c.ownerNotes, ''),
    declineText: str(c.declineText, ''),
    purposeNote: str(c.purposeNote, ''),
    languages: list<string>(c.languages, []).length
      ? list<string>(c.languages, [])
      : base.languages,
    topics: list(c.topics, base.topics),
    suggestedQuestions: list<string>(c.suggestedQuestions, []),
    prechat: list(c.prechat, base.prechat),
    extraNever: list<string>(c.extraNever, []),
    ...(c.packRules ? { packRules: packRulesOf(c.packRules) } : {}),
    knowledgeDocumentIds: list<string>(c.knowledgeDocumentIds, []),
    // An explicit null (no pack) is kept as it was; only a missing key gets the default.
    safetyPackId:
      'safetyPackId' in c ? (c.safetyPackId as never) : base.safetyPackId,
    branding: {
      ...branding,
      title: str(branding.title, ''),
      assistantName: str(branding.assistantName, ''),
    },
  } as BotDraft;
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

/** One language: that one; several: each person's own, from the page's choice of two. */
/** Stage 5: the draft's languages as the live chatbot's `enabledLanguages`, when there are any. */
export function enabledLanguagesPatch(languages: string[] | null | undefined): {
  enabledLanguages?: string[];
} {
  const tags = [
    ...new Set(
      (languages ?? []).filter(
        (l) =>
          typeof l === 'string' &&
          /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(l),
      ),
    ),
  ].slice(0, 30);
  // FIX-14DEC P12: never a language the safety test can't check (the last one always stays).
  const testable = testableLanguages(tags);
  return testable.length ? { enabledLanguages: testable } : {};
}

export function pageLanguage(languages: string[]): BotPageLanguage {
  if (languages.length > 1) return 'auto';
  return languages[0] === 'hi' ? 'hi' : 'en';
}

/**
 * SV3-13 (E-19): the access a publish leaves the page with. "invite" is what every Turn on sends;
 * an existing page that is open to anyone with the link keeps that while the platform allows it.
 * Any other choice is the request's own.
 */
export function keptPageAccess(
  asked: BotPageAccess,
  current: BotPageAccess | null,
  publicAllowed: boolean,
): BotPageAccess {
  if (
    asked === BotPageAccess.INVITE &&
    current === BotPageAccess.PUBLIC &&
    publicAllowed
  )
    return BotPageAccess.PUBLIC;
  return asked;
}
