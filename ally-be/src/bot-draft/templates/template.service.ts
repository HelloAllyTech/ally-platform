import { isDefaultName, realName } from '../name-placeholders';
import { withTemplateVoice } from '../../chatbot/voice/template-voices';
import { setBotPack } from '../safety-pack/bot-pack';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OPT_IN_SWITCHES,
  optInSwitchOn,
  sessionsEnabled,
} from '../../chatbot/safety/switches';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { SentencesService } from '../../chatbot/sentences/sentences.service';
import { templateSentences } from '../../chatbot/templates/template-sentences';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { Chatbot } from '../../chatbot/entity/chatbot.entity';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { ListOwnerService } from '../../chatbot/lists/list-owner.service';
import { ListRecordsService } from '../../chatbot/lists/list-records.service';
import { ListRefusalException } from '../../chatbot/lists/list-refusals';
import { HEALTH_PACKS } from '../../chatbot/lists/ready-made-lists';
import { loadList } from '../../chatbot/lists/list-store';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';
import {
  planInstall,
  type InstallPlan,
  type SetupAnswer,
  type SetupAnswers,
} from '../../chatbot/templates/template-plan';
import { phoneIn } from '../../chatbot/engine/phone-text';
import { validateHumanContact } from '../../chatbot/safety/safety-terms';
import type { ExactAnswer } from '../../chatbot/exact-answers/exact-answer';
import { listDefinition } from '../../chatbot/templates/template-lists';
import {
  createTabOf,
  installedInstructions,
  isTabSuggested,
  TEMPLATE_GROUPS,
  type SetupCheck,
  type UseCaseTemplate,
} from '../../chatbot/templates/templates';
import { checkOf } from '../../chatbot/templates/setup-check';
import type { ChatbotSettingsOverride } from '../../chatbot/type/chatbot.type';
import { LoggerService } from '../../logger/logger.service';
import { ChatbotCheckupCase } from '../entity/chatbot-checkup.entity';
import { ChatbotTemplateInstall } from '../entity/chatbot-template-install.entity';
import { BotDraftEntity } from '../entity/bot-draft.entity';
import {
  BotDraftActor,
  BotDraftStatus,
  PurposeId,
  SafetyPackId,
} from '../enum/bot-draft.enum';
import { CARE_TEAM_PACK_FIXED_MESSAGE } from '../safety-pack/safety-lock';
import { careTeamSettings } from '../../chatbot/care-team/care-team-settings';
import {
  cantCombinePacksText,
  packFor,
  packRequest,
} from '../safety-pack/safety-packs';
import { BotDraftPublishService } from '../service/bot-draft-publish.service';
import { BotDraftService } from '../service/bot-draft.service';
import { TemplateRegistryService } from './template-registry.service';
import { copyTemplateDocuments } from './template-documents';
import { KnowledgeBaseService } from '../../knowledge-base/service/knowledge-base.service';
import { isLiveDraft } from '../working-copy/staged-fields';
import type { DraftEvent } from '../type/bot-draft.type';
import { installedThread } from '../../chatbot/sessions/session-checkup';
import type {
  TemplateLeverApplier,
  TemplateLeverOutcome,
} from '../../chatbot/templates/template-levers';

/** What happened to the safety pack. */
export type PackOutcome =
  | { outcome: 'none' }
  | { outcome: 'raised'; pack: string }
  | { outcome: 'kept'; pack: string; asked: string }
  | { outcome: 'cant_combine'; pack: string; asked: string; message: string };

export interface InstallResult {
  template: { id: string; name: string };
  /** List names added, and the ones already there, left as they were. */
  added: string[];
  skipped: string[];
  pack: PackOutcome;
  checkups: number;
  examples: number;
  /** Where people message, when the owner said (Share opens on it). */
  channels: string[] | null;
  /** Starter documents added as the good bot's own (titles); one it already had is left out. */
  documents: string[];
  /** Good Bots: what happened to the template's lever presets (none when it has none). */
  levers?: TemplateLeverOutcome;
}

/** Where an assistant came from, for Overview and How it works. */
export interface TemplateOrigin {
  id: string;
  name: string;
}

/** A template's example entries the owner hasn't changed yet, per list. */
export interface ExamplesLeft {
  total: number;
  lists: { key: string; name: string; count: number }[];
}

const EXTERNAL_ID = (templateId: string, caseId: string) =>
  `template:${templateId}:${caseId}`.slice(0, 64);
export const starterCaseExternalId = EXTERNAL_ID;

/**
 * One starter checkup question as a template writes it: the assistant's own, confirmed, kept when
 * questions are generated again. Shared by an install and SS1's upgrade to a newer version.
 */
export function starterCaseFields(
  chatbotId: string,
  templateId: string,
  c: InstallPlan['cases'][number],
  position: number,
  userId: number | null,
): Partial<ChatbotCheckupCase> {
  return {
    chatbotId,
    question: c.question,
    expect: c.expect,
    facts: c.facts,
    mustNot: c.mustNot,
    alsoOk: c.alsoOk,
    // SS1 S3: a whole-session case keeps its step on its source and runs in its thread.
    source: (c.sessionStep
      ? { kind: '', session_step: c.sessionStep }
      : { kind: '' }) as never,
    ...(c.thread ? { thread: installedThread(templateId, c.thread) } : {}),
    origin: 'generated',
    confirmed: true,
    status: 'active',
    hardFail: c.hardFail,
    tier: c.hardFail ? 'must_pass' : 'nice_to_pass',
    position,
    externalId: EXTERNAL_ID(templateId, c.id),
    createdBy: userId,
  };
}

/**
 * Use-case templates (T1): the catalogue, and installing one on an assistant in one transaction.
 *
 * Installing never publishes: nothing here sets an assistant's status, so it never counts against
 * the plan's published-assistant limit (CR1), and it isn't an owner-side run. A pack is applied
 * only when it is stricter than the one the assistant has (Q3-fast's `packRequest`). Every add,
 * change or cancel the lists allow still needs the person's "yes" in a later message: H1 enforces
 * that in the gateway, whatever a list's line says.
 */
/** A stored setup answer as a person would read it. */
function answerInWords(value: unknown): string | null {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.join(', ') : null;
  if (typeof value === 'string') return value.trim() || null;
  return null;
}

@Injectable()
export class TemplateService {
  private readonly logger = LoggerService.getInstance(TemplateService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly access: ChatbotAccessService,
    private readonly lists: ListOwnerService,
    private readonly records: ListRecordsService,
    private readonly drafts: BotDraftService,
    private readonly publish: BotDraftPublishService,
    private readonly registry: TemplateRegistryService,
    // MD1: the care-team template is offered only with ASSISTANT_CARE_TEAM_ENABLED on.
    @Optional() private readonly config?: ConfigService,
    // Starter documents. Always provided by the module; specs that don't copy documents omit it.
    private readonly knowledge?: KnowledgeBaseService,
    // TE1 step 7: the template's rules. Specs that don't install rules omit it.
    @Optional() private readonly sentences?: SentencesService,
  ) {}

  /**
   * Good Bots: writes a template's lever presets through the config registry. Registered by the
   * copilot module, which owns the registry and already imports this one (as the go-live gate's
   * Apply check is); without it, presets are left out and the install is otherwise the same.
   */
  private leverApplier?: TemplateLeverApplier;

  registerLeverPresets(applier: TemplateLeverApplier): void {
    this.leverApplier = applier;
  }

  /** Applies the presets after everything else is in place. A failure never undoes the install. */
  private async applyLevers(
    chatbotId: string,
    template: UseCaseTemplate,
    setup: boolean,
    name: string,
  ): Promise<TemplateLeverOutcome | undefined> {
    const userId = Number(ExecutionManager.getUserId() ?? 0);
    if (!this.leverApplier || !template.levers || !userId) return undefined;
    try {
      return await this.leverApplier({
        chatbotId,
        template,
        userId,
        setup,
        name,
      });
    } catch (error) {
      this.logger.warn(
        `Template ${template.id}: its lever presets were not applied to ${chatbotId}: ${(error as Error).message}`,
      );
      return undefined;
    }
  }

  /** MD1: whether the care-team template may be offered and installed (stop 3, the sign-off). */
  private careTeamOn(): boolean {
    return optInSwitchOn(this.config, OPT_IN_SWITCHES.careTeam);
  }

  // ---- the catalogue ---------------------------------------------------------------------------

  /** The cards, in two groups, the suggested one first in its group. */
  async catalogue({
    industry,
    has = [],
    forSetup = true,
  }: { industry?: string | null; has?: string[]; forSetup?: boolean } = {}) {
    // MD1 (P17): the care-team assistant is only ever set up new, so Tools never offers it.
    const TEMPLATES = (await this.registry.all()).filter(
      (t) =>
        t.pack !== SafetyPackId.CARE_TEAM_INTERNAL ||
        (forSetup && this.careTeamOn()),
    );
    const suggested =
      (industry && TEMPLATES.find((t) => t.suggested_for.includes(industry))) ||
      null;
    const card = (t: UseCaseTemplate) => ({
      id: t.id,
      group: t.group,
      name: t.name,
      one_liner: t.one_liner,
      for: t.for,
      icon: t.icon,
      purpose: t.purpose,
      pack: t.pack ? (packFor(t.pack)?.name ?? null) : null,
      hand_over: t.hand_over,
      memory: t.memory,
      lists: t.lists.map((use) => ({
        key: use.key,
        name: listName(use.key),
        optional: Boolean(use.only_if),
        has: has.includes(use.key),
      })),
      setup: t.setup.map((q) => ({
        key: q.key,
        ask: q.ask,
        kind: q.kind,
        ...(q.choices ? { choices: q.choices } : {}),
        ...(q.hint ? { hint: q.hint } : {}),
        ...(q.yes ? { yes: q.yes } : {}),
      })),
      checkups: t.checkups.length,
      suggested: suggested?.id === t.id,
      // TE1 (§16.4): the Create tab it's offered on, and whether it's that tab's suggestion.
      create_tab: createTabOf(t),
      tab_suggested: isTabSuggested(t),
      // "About this template", for the builder choosing; null when staff haven't written one.
      about: t.about ?? null,
      // The starter documents it adds: titles only, the text is the bot's once installed.
      documents: (t.documents ?? []).map((d) => ({ title: d.title })),
    });
    return {
      suggested: suggested?.id ?? null,
      groups: TEMPLATE_GROUPS.filter((group) =>
        TEMPLATES.some((t) => t.group === group.id),
      ).map((group) => {
        const items = TEMPLATES.filter((t) => t.group === group.id);
        const first = items.filter((t) => t.id === suggested?.id);
        return {
          id: group.id,
          name: group.name,
          templates: [
            ...first,
            ...items.filter((t) => t.id !== suggested?.id),
          ].map(card),
        };
      }),
    };
  }

  /** The templates as owners are served them: built-ins with staff's published versions over them. */
  served(): Promise<readonly UseCaseTemplate[]> {
    return this.registry.all();
  }

  /** The catalogue for an assistant: what it already has, suggested from its setup's industry. */
  async catalogueFor(chatbotId: string) {
    await this.access.assert(chatbotId, ChatbotMemberRole.VIEWER);
    const [draft] = (await this.dataSource.query(
      `SELECT industry FROM bot_drafts WHERE chatbot_id = $1 ORDER BY "updatedAt" DESC LIMIT 1`,
      [chatbotId],
    )) as { industry: string | null }[];
    const has = (
      (await this.dataSource.query(
        `SELECT key FROM collections WHERE chatbot_id = $1 AND deleted_at IS NULL`,
        [chatbotId],
      )) as { key: string }[]
    ).map((r) => r.key);
    return this.catalogue({ industry: draft?.industry, has, forSetup: false });
  }

  // ---- installing ------------------------------------------------------------------------------

  /** Tools → Add from a template: an existing assistant keeps everything it has. */
  async installOnAssistant(
    chatbotId: string,
    templateId: string,
    answers: SetupAnswers,
  ): Promise<InstallResult> {
    await this.access.assert(chatbotId, ChatbotMemberRole.OWNER);
    const { template, version } = await this.templateOrRefuse(templateId);
    // MD1 (P17): never added to an assistant that already exists.
    if (template.pack === SafetyPackId.CARE_TEAM_INTERNAL) {
      throw new ForbiddenException({
        errorCode: 'care_team_pack_fixed',
        message: CARE_TEAM_PACK_FIXED_MESSAGE,
      });
    }
    const draft = await this.draftOf(chatbotId);
    const { result, plan } = await this.install(chatbotId, template, answers, {
      setup: false,
      version,
    });
    // The setup answers the assistant answers from: in its owner's notes, as setup writes them.
    // OX1 D4: on a live assistant they wait for Publish changes.
    if (draft && plan.facts.length) {
      await this.publish.saveOwnerNotes(
        draft,
        withNotes(draft.draftConfig.ownerNotes, plan.facts),
      );
    }
    if (draft && plan.exactAnswers.length) {
      await this.saveExactAnswers(draft.id, plan.exactAnswers);
    }
    if (draft) {
      result.documents = await this.addStarterDocuments(template, draft);
    }
    const levers = await this.applyLevers(
      chatbotId,
      template,
      false,
      realName(draft?.draftConfig.name, 'the organisation'),
    );
    return levers ? { ...result, levers } : result;
  }

  /**
   * UX3 (U2): a question skipped at setup, answered later from Your answers. Only written answers
   * (text): the phone, yes/no and choice questions feed the helpline, safety rules and languages,
   * which have their own settings. The answer is kept as typed and marked as answered later, and
   * what it says goes into its notes the way setup puts it there. Nothing else is installed: an
   * answer for a list is offered as entries from Your answers, as before. RX1 H1: one case of
   * `applySetupAnswer`.
   */
  async answerLater(
    chatbotId: string,
    key: string,
    text: string,
  ): Promise<{ key: string; staged: boolean }> {
    const { staged } = await this.applySetupAnswer(chatbotId, key, text, {
      later: true,
    });
    return { key, staged };
  }

  /**
   * RX1 H1: one setup answer given after the install (the copilot interview's
   * answer_template_question, or Your answers), applied exactly as setup would have applied it:
   * merged into the install's answers, then only what `planInstall` adds for it is written (its
   * notes, a list a yes turns on with its abilities and entries, new entries, the helpline, the
   * hand-over's hours, an exact answer). Applying the same answer again changes nothing.
   *
   * A phone number is the owner's own, confirmed for crisis replies, when they typed it: in the
   * interview, only when it is in their own words (`personWords`); one read from a page or a
   * document waits for their confirmation (decision 1).
   */
  /**
   * FIX-14DEC (UI10): a setup question as the owner saw it, for the Copilot's receipt of their
   * answer. Null when the bot wasn't made from a template or the question isn't in it.
   */
  async setupQuestionOf(
    chatbotId: string,
    key: string,
  ): Promise<{
    ask: string;
    yes: string | null;
    kind: string;
    choices?: string[];
    hint: string | null;
    suggestions: string[];
    why: string | null;
    check: SetupCheck | null;
    skip: boolean;
    /** What is saved for it now, in words; null while it is open. */
    answer: string | null;
  } | null> {
    const install = await this.dataSource
      .getRepository(ChatbotTemplateInstall)
      .findOne({ where: { chatbotId }, order: { installedAt: 'ASC' } });
    if (!install) return null;
    const found = await this.registry.byId(install.templateId);
    const question = found?.template.setup.find((q) => q.key === key);
    // The build lane asks it in the template's own words, with its choices and hint.
    return question
      ? {
          ask: question.ask,
          yes: question.yes ?? null,
          kind: question.kind,
          ...(question.choices ? { choices: question.choices } : {}),
          hint: question.hint ?? null,
          suggestions: question.suggestions ?? [],
          why: question.why ?? null,
          check: checkOf(question),
          skip: question.skip !== false,
          answer: answerInWords(
            (install.setupAnswers as Record<string, unknown> | null)?.[key],
          ),
        }
      : null;
  }

  async applySetupAnswer(
    chatbotId: string,
    key: string,
    value: SetupAnswer,
    {
      userId,
      personWords,
      later = false,
    }: { userId?: number; personWords?: string; later?: boolean } = {},
  ): Promise<{
    facts: number;
    lists: string[];
    entries: number;
    helpline: boolean;
    hours: boolean;
    exact_answers: number;
    staged: boolean;
  }> {
    await this.access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
    const repo = this.dataSource.getRepository(ChatbotTemplateInstall);
    const install = await repo.findOne({
      where: { chatbotId },
      order: { installedAt: 'ASC' },
    });
    if (!install) {
      throw new NotFoundException({
        errorCode: 'no_setup_answers',
        message: 'This good bot wasn’t set up from an example.',
      });
    }
    const { template, version } = await this.templateOrRefuse(
      install.templateId,
    );
    const question = template.setup.find((q) => q.key === key);
    if (!question) {
      throw new NotFoundException({
        errorCode: 'unknown_question',
        message: 'That question isn’t in this example.',
      });
    }
    if (later && question.kind !== 'text' && question.kind !== 'long_text') {
      throw new BadRequestException({
        errorCode: 'answer_in_settings',
        message: 'Change this one where it’s used.',
      });
    }
    const answer = answerFor(question, value);
    if (answer === null) {
      throw new BadRequestException({
        errorCode: 'empty_answer',
        message: 'Write an answer first.',
      });
    }
    const before = (install.setupAnswers ?? {}) as SetupAnswers &
      Record<string, unknown>;
    const after: SetupAnswers & Record<string, unknown> = {
      ...before,
      [key]: answer,
    };
    if (later) {
      const marked = Array.isArray(before[ANSWERED_LATER_KEY])
        ? (before[ANSWERED_LATER_KEY] as string[])
        : [];
      after[ANSWERED_LATER_KEY] = marked.includes(key)
        ? marked
        : [...marked, key];
    }
    if (question.kind === 'phone') {
      const read = Array.isArray(before[READ_KEY])
        ? (before[READ_KEY] as string[]).filter((k) => k !== key)
        : [];
      const typed =
        personWords === undefined ||
        ownWords(String(answer), personWords ?? '');
      if (!typed) read.push(key);
      if (read.length) after[READ_KEY] = read;
      else delete after[READ_KEY];
    }

    if (later) {
      // UX3 as before: written answers only, into the notes. Facts don't depend on the zone.
      const zone = 'Asia/Kolkata';
      const had = planInstall(template, before, { zone }).facts;
      const added = planInstall(template, after, { zone }).facts.filter(
        (f) => !had.includes(f),
      );
      install.setupAnswers = after as Record<string, unknown>;
      await repo.save(install);
      const staged = await this.addNotes(chatbotId, added);
      return {
        facts: added.length,
        lists: [],
        entries: 0,
        helpline: false,
        hours: false,
        exact_answers: 0,
        staged,
      };
    }

    const chatbot = await this.dataSource
      .getRepository(Chatbot)
      .findOneOrFail({ where: { id: chatbotId } });
    const zone = await this.lists.timeZone(chatbot);
    const was = planInstall(template, before, { zone });
    const now = planInstall(template, after, { zone });
    const same = (a: unknown, b: unknown) =>
      JSON.stringify(a) === JSON.stringify(b);
    const facts = now.facts.filter((f) => !was.facts.includes(f));
    const exact = now.exactAnswers.filter(
      (e) => !was.exactAnswers.some((w) => same(w, e)),
    );

    const done = await this.dataSource.transaction(async (m) => {
      const [row] = (await m.query(
        `SELECT settings, safety_pack AS "safetyPack" FROM chatbots WHERE id = $1 FOR UPDATE`,
        [chatbotId],
      )) as {
        settings: ChatbotSettingsOverride | null;
        safetyPack: string | null;
      }[];
      // A list a yes turns on, written as setup writes it; one the bot already has is left as is.
      const fresh: InstallPlan['lists'] = [];
      for (const list of now.lists) {
        if (was.lists.some((w) => w.use.key === list.use.key)) continue;
        if (!(await loadList(m, chatbotId, list.use.key))) fresh.push(list);
      }
      await this.lists.createLists(
        m,
        chatbotId,
        fresh.map((l) => l.definition),
        {
          health: HEALTH_PACKS.has(row?.safetyPack ?? ''),
          options: now.options,
        },
      );
      for (const { use } of fresh) {
        await this.lists.setAbilitiesIn(
          m,
          chatbotId,
          use.key,
          { find: use.find, create: use.create, update: use.update },
          use.line,
        );
        await writeProvenance(m, chatbotId, use.key, template.id, version);
      }
      let entries = 0;
      for (const { use } of now.lists) {
        const isFresh = fresh.some((f) => f.use.key === use.key);
        const had = was.entries[use.key] ?? [];
        for (const entry of now.entries[use.key] ?? []) {
          // An existing list gets only the owner's new entries, never the examples again.
          if (!isFresh && (entry.example || had.some((h) => same(h, entry))))
            continue;
          if (!isFresh && !(await loadList(m, chatbotId, use.key))) continue;
          try {
            await this.records.create(
              chatbotId,
              use.key,
              {
                kind: 'template',
                templateId: template.id,
                example: entry.example,
              },
              entry.values,
              { manager: m },
            );
          } catch (error) {
            // FX15 D-12: "Use your recommendation" failed whole with "That method is already
            // taken": an answer naming an entry the list already has (by its one-per detail)
            // is already there. The check runs before any write, so the rest goes ahead.
            if (
              error instanceof ListRefusalException &&
              error.refusal.code === 'unique_taken'
            ) {
              continue;
            }
            throw error;
          }
          if (!entry.example) {
            entries += 1;
            // FX15 D-12: the owner's entry takes the place of the example it names.
            await replaceExample(m, chatbotId, use.key, entry.values);
          }
        }
      }

      const settings: ChatbotSettingsOverride = {
        ...((
          (await m.query(`SELECT settings FROM chatbots WHERE id = $1`, [
            chatbotId,
          ])) as { settings: ChatbotSettingsOverride | null }[]
        )[0]?.settings ?? {}),
      };
      let helpline = false;
      if (now.helpline && now.helpline !== was.helpline) {
        Object.assign(
          settings,
          helplineFromAnswer(
            settings,
            now.helpline,
            !readFromSources(template, after),
          ),
        );
        helpline = true;
      }
      let hours = false;
      if (now.hours && !same(now.hours, was.hours)) {
        settings.handover = { ...(settings.handover ?? {}), hours: now.hours };
        hours = true;
      }
      if (helpline || hours || fresh.length) {
        await m.query(
          `UPDATE chatbots SET settings = $2::jsonb WHERE id = $1`,
          [chatbotId, JSON.stringify(settings)],
        );
      }
      install.setupAnswers = after as Record<string, unknown>;
      install.added = [
        ...new Set([...(install.added ?? []), ...fresh.map((l) => l.use.key)]),
      ];
      await m.getRepository(ChatbotTemplateInstall).save(install);
      return {
        lists: fresh.map((l) => l.definition.name),
        entries,
        helpline,
        hours,
      };
    });
    const staged = await this.addNotes(chatbotId, facts);
    const draft = exact.length ? await this.draftOf(chatbotId) : null;
    if (draft) await this.saveExactAnswers(draft.id, exact);
    this.logger.info(
      `Setup answer ${key} applied on chatbot ${chatbotId}: ${facts.length} notes, ${done.lists.length} lists, ${done.entries} entries`,
    );
    return {
      facts: facts.length,
      ...done,
      exact_answers: draft ? exact.length : 0,
      staged,
    };
  }

  /** Lines added to the working copy's notes (OX1 D4: on a live bot they wait for Publish). */
  private async addNotes(chatbotId: string, lines: string[]): Promise<boolean> {
    if (!lines.length) return false;
    const draft = await this.draftOf(chatbotId);
    if (!draft) return false;
    const { staged } = await this.publish.saveOwnerNotes(
      draft,
      withNotes(draft.draftConfig.ownerNotes, lines),
    );
    return staged;
  }

  /** RX1 H9: exact answers from setup on the working copy; Publish changes makes them live. */
  private async saveExactAnswers(
    draftId: string,
    items: InstallPlan['exactAnswers'],
  ): Promise<void> {
    const fresh = await this.drafts.findById(draftId);
    if (!fresh) return;
    await this.drafts.update(fresh, {
      draftConfig: {
        ...fresh.draftConfig,
        exactAnswers: withExactAnswers(fresh.draftConfig.exactAnswers, items),
      },
    });
  }

  /** Setup: the draft takes the template's purpose, pack, instructions and languages too. */
  async installOnDraft(
    draft: BotDraftEntity,
    templateId: string,
    answers: SetupAnswers,
    {
      starterDocuments = true,
    }: {
      /** A library template copies its own documents instead of its base's starters. */
      starterDocuments?: boolean;
    } = {},
  ): Promise<{ result: InstallResult; draft: BotDraftEntity }> {
    if (!draft.chatbotId)
      throw new NotFoundException('That setup was not found.');
    const { template, version } = await this.templateOrRefuse(templateId);
    await this.access.assert(draft.chatbotId, ChatbotMemberRole.OWNER);
    // MD1 (P17): the care-team assistant only on a new assistant, never one that went live.
    const careTeam = template.pack === SafetyPackId.CARE_TEAM_INTERNAL;
    if (careTeam && !this.careTeamOn()) {
      throw new NotFoundException('That template was not found.');
    }
    if (careTeam && draft.status === BotDraftStatus.PUBLISHED) {
      throw new ForbiddenException({
        errorCode: 'care_team_pack_fixed',
        message: CARE_TEAM_PACK_FIXED_MESSAGE,
      });
    }
    const { result, plan } = await this.install(
      draft.chatbotId,
      template,
      answers,
      {
        setup: true,
        draftPack: draft.safetyPack ? draft.draftConfig.safetyPackId : null,
        version,
      },
    );

    let fresh = (await this.drafts.findById(draft.id)) ?? draft;
    const config = fresh.draftConfig;
    // RX1 H2: `{name}` is kept and filled in when the prompt is built, from the current name, so
    // a bot named after setup (the copilot's Create) never says "the organisation".
    const instructions = installedInstructions(template, '{name}');
    const event: DraftEvent = {
      id: randomUUID(),
      at: new Date().toISOString(),
      actor: BotDraftActor.OWNER,
      kind: 'template',
      summary: `Set up from ${template.name}`,
    };
    fresh = await this.drafts.update(
      fresh,
      {
        // FIX-14DEC (UI4): the draft says which template it came from and is no longer blank.
        // Before, neither was written: the screen took the bot for a blank one, so the template's
        // welcome and setup questions never showed, and a reload applied the template again.
        blank: false,
        touchedAt: fresh.touchedAt ?? new Date(),
        source: {
          ...fresh.source,
          template: {
            id: template.id,
            version: version ?? 0,
            name: template.name,
            base: template.id,
            lists: [...result.added, ...result.skipped],
          },
        },
        draftConfig: {
          ...config,
          purpose: template.purpose,
          purposeNote:
            template.purpose === PurposeId.CUSTOM ? config.purposeNote : '',
          instructions: config.instructions?.includes(instructions)
            ? config.instructions
            : [instructions, config.instructions?.trim()]
                .filter(Boolean)
                .join('\n\n'),
          ...(plan.languages ? { languages: plan.languages } : {}),
          ownerNotes: withNotes(config.ownerNotes, plan.facts),
          // RX1 H9: the owner's words, given word for word.
          ...(plan.exactAnswers.length
            ? {
                exactAnswers: withExactAnswers(
                  config.exactAnswers,
                  plan.exactAnswers,
                ),
              }
            : {}),
          ...(template.organisation_only &&
          config.access.mode === 'invite' &&
          !config.access.emails.length &&
          !config.access.organisationIds.length
            ? { access: { ...config.access, mode: 'organisation' } }
            : {}),
        },
      },
      [event],
    );
    if (result.pack.outcome === 'raised' && plan.pack) {
      fresh = await this.drafts.setSafety(fresh, fresh.industry, plan.pack, {
        careTeamTemplate: careTeam,
      });
    }
    if (starterDocuments) {
      result.documents = await this.addStarterDocuments(template, fresh);
      if (result.documents.length && fresh.source?.template) {
        fresh = await this.drafts.update(fresh, {
          source: {
            ...fresh.source,
            template: {
              ...fresh.source.template,
              documents: result.documents.length,
            },
          },
        });
      }
    }
    // Last, so the registry writes on top of the draft as the template left it.
    const levers = await this.applyLevers(
      draft.chatbotId,
      template,
      true,
      realName(config.name, 'the organisation'),
    );
    if (levers) fresh = (await this.drafts.findById(draft.id)) ?? fresh;
    return { result: levers ? { ...result, levers } : result, draft: fresh };
  }

  /**
   * The template's starter documents (from the registry, so a published version counts), copied as
   * the good bot's own through the library templates' path and queued for indexing. A title the
   * bot already has is skipped, and one install at a time per bot copies, so a re-run or a double
   * click never adds a document twice. On a live bot they wait for Publish changes. A failure is
   * logged and leaves the install in place: running it again adds what is missing.
   */
  private async addStarterDocuments(
    template: UseCaseTemplate,
    draft: BotDraftEntity,
  ): Promise<string[]> {
    const documents = template.documents ?? [];
    if (!documents.length || !this.knowledge || !draft.chatbotId) return [];
    const chatbotId = draft.chatbotId;
    const knowledge = this.knowledge;
    try {
      return await this.dataSource.transaction(async (m) => {
        await m.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
          `template_documents:${chatbotId}`,
        ]);
        const [bot] = (await m.query(
          `SELECT status FROM chatbots WHERE id = $1`,
          [chatbotId],
        )) as { status: string }[];
        const have = (
          (await m.query(
            `SELECT d.title FROM kb_documents d
              WHERE d.archived_at IS NULL
                AND (d.owner_chatbot_id = $1
                     OR d.id IN (SELECT document_id FROM chatbot_documents WHERE chatbot_id = $1))`,
            [chatbotId],
          )) as { title: string }[]
        ).map((r) => r.title);
        const name = realName(draft.draftConfig?.name, '');
        const created = await copyTemplateDocuments(
          { knowledge, drafts: this.drafts },
          {
            chatbotId,
            draft,
            documents,
            name: name && !isDefaultName(name) ? name : null,
            staged: isLiveDraft(draft, bot ?? {}),
            have,
          },
        );
        return created.map((d) => d.title);
      });
    } catch (error) {
      this.logger.warn(
        `Starter documents for template ${template.id} on chatbot ${chatbotId} failed: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return [];
    }
  }

  /**
   * Writes the plan in one transaction: the lists the assistant doesn't have yet (with their
   * switches, lines, choices and entries), hand-over, memory and the helpline number, a stricter
   * pack, the starter checkup questions and the install's record. Lists already there are named
   * and left exactly as they are.
   */
  private async install(
    chatbotId: string,
    template: UseCaseTemplate,
    answers: SetupAnswers,
    {
      setup,
      draftPack = null,
      version = null,
    }: {
      setup: boolean;
      draftPack?: SafetyPackId | null;
      /** The managed template's version, so an install records which wording it started from. */
      version?: number | null;
    },
  ): Promise<{ result: InstallResult; plan: InstallPlan }> {
    const chatbot = await this.dataSource
      .getRepository(Chatbot)
      .findOneOrFail({ where: { id: chatbotId } });
    const zone = await this.lists.timeZone(chatbot);
    const plan = planInstall(template, answers, { zone });
    const userId = Number(ExecutionManager.getUserId() ?? 0) || null;

    const result = await this.dataSource.transaction(async (m) => {
      const [row] = (await m.query(
        `SELECT settings, safety_pack AS "safetyPack", rules FROM chatbots WHERE id = $1 FOR UPDATE`,
        [chatbotId],
      )) as {
        settings: ChatbotSettingsOverride | null;
        safetyPack: string | null;
        rules: Chatbot['rules'] | null;
      }[];

      // The pack: only ever stricter. On a draft, the draft's own pack is what counts.
      const current = setup
        ? draftPack
        : (row.safetyPack as SafetyPackId | null);
      // MD1 (P17): its own template in setup puts Care team safety on, whatever setup classified.
      const pack =
        setup && plan.pack === SafetyPackId.CARE_TEAM_INTERNAL
          ? { outcome: 'raised' as const, pack: packFor(plan.pack)!.name }
          : this.packOutcome(current, plan.pack);
      const effectivePack =
        pack.outcome === 'raised' ? plan.pack : (current ?? null);

      // Lists: the ones already there are skipped and named, never changed.
      const fresh: InstallPlan['lists'] = [];
      const skipped: string[] = [];
      for (const list of plan.lists) {
        if (await loadList(m, chatbotId, list.use.key))
          skipped.push(list.use.key);
        else fresh.push(list);
      }
      await this.lists.createLists(
        m,
        chatbotId,
        fresh.map((l) => l.definition),
        {
          health: HEALTH_PACKS.has(effectivePack ?? ''),
          options: plan.options,
        },
      );
      let examples = 0;
      for (const { use } of fresh) {
        await this.lists.setAbilitiesIn(
          m,
          chatbotId,
          use.key,
          { find: use.find, create: use.create, update: use.update },
          use.line,
        );
        await writeProvenance(m, chatbotId, use.key, template.id, version);
      }
      for (const { use } of fresh) {
        for (const entry of plan.entries[use.key] ?? []) {
          await this.records.create(
            chatbotId,
            use.key,
            {
              kind: 'template',
              templateId: template.id,
              example: entry.example,
            },
            entry.values,
            { manager: m },
          );
          if (entry.example) examples += 1;
        }
      }

      // Settings, read again: the list switches above wrote abilities.
      const [now] = (await m.query(
        `SELECT settings FROM chatbots WHERE id = $1`,
        [chatbotId],
      )) as { settings: ChatbotSettingsOverride | null }[];
      const settings: ChatbotSettingsOverride = { ...(now?.settings ?? {}) };
      // Hand-over is only ever turned on; on an existing assistant memory stays as the owner set it.
      if (template.hand_over) {
        settings.abilities = {
          ...(settings.abilities ?? {}),
          hand_over: 'do_it',
        };
      }
      if (setup) {
        settings.memory = {
          ...(settings.memory ?? {}),
          on: template.memory,
          // TF1 B1: told, not asked (adults); "forget me" erases.
          notice: template.memory ? (template.memory_notice ?? null) : null,
        };
      }
      // TF1 round 2 (Saathi B-13): the template's voice for every fixed text a person sees,
      // never over a text the owner changed.
      const voice = withTemplateVoice(settings.voice, template.id);
      if (voice) settings.voice = voice;
      // MD1: the care-team assistant's settings (setup only): who the clinical lead is (alerted on
      // a client at risk, D2), the crisis procedure, adults only, memory off, 30 days at most.
      if (
        setup &&
        plan.careTeam &&
        template.pack === SafetyPackId.CARE_TEAM_INTERNAL
      ) {
        Object.assign(settings, careTeamSettings(settings, plan.careTeam));
      }
      // SS1 S4: a session template's script, on a new assistant only, while sessions are on.
      // RX1 D2: `{name}` is filled in when the session runs, from the current name.
      if (setup && template.session && sessionsEnabled()) {
        settings.session = template.session;
      }
      if (plan.helpline && (setup || !settings.helplineNumbers?.trim())) {
        Object.assign(
          settings,
          helplineFromAnswer(
            settings,
            plan.helpline,
            !readFromSources(template, answers),
          ),
        );
      }
      // RX1 H4: setup's hours, when they read one way, are the hand-over's opening hours (which
      // the outside-hours rule reads). Hours the owner already set are kept.
      if (plan.hours && !settings.handover?.hours) {
        settings.handover = { ...(settings.handover ?? {}), hours: plan.hours };
      }
      // MD1 (T5, P1): the staff invited by name, on its "Who can use it" list. The page is
      // organisation-only, so only people in the organisation can sign in with them.
      if (
        setup &&
        template.pack === SafetyPackId.CARE_TEAM_INTERNAL &&
        plan.careTeam?.staff.length
      ) {
        await m.query(
          `INSERT INTO chatbot_audience (chatbot_id, kind, value, created_by)
           SELECT $1, 'email', email, $3 FROM unnest($2::text[]) AS email
           ON CONFLICT (chatbot_id, kind, value) DO NOTHING`,
          [chatbotId, plan.careTeam.staff, userId],
        );
      }
      await m.query(`UPDATE chatbots SET settings = $2::jsonb WHERE id = $1`, [
        chatbotId,
        JSON.stringify(settings),
      ]);
      if (!setup && pack.outcome === 'raised' && plan.pack) {
        const next = packFor(plan.pack)!;
        const packChange = {
          from: current ?? null,
          to: next.id,
          reason: null,
          lessStrict: false,
          at: new Date().toISOString(),
          by: userId,
        };
        // TF1 S3: publishing writes the working copy's pack, so it carries this one too.
        await setBotPack(m, chatbotId, next.id, packChange, userId);
      }

      // Starter checkup questions: the assistant's own, kept when questions are generated again.
      const cases = m.getRepository(ChatbotCheckupCase);
      const ids = plan.cases.map((c) => EXTERNAL_ID(template.id, c.id));
      const had = new Set(
        (
          await cases.find({ where: { chatbotId }, select: ['externalId'] })
        ).map((c) => c.externalId),
      );
      const rows = plan.cases
        .filter((c, i) => !had.has(ids[i]))
        .map((c, i) =>
          cases.create(
            starterCaseFields(chatbotId, template.id, c, 100 + i, userId),
          ),
        );
      if (rows.length) await cases.save(rows);

      await m.getRepository(ChatbotTemplateInstall).save(
        m.getRepository(ChatbotTemplateInstall).create({
          chatbotId,
          templateId: template.id,
          templateVersion: version,
          setupAnswers: answers as Record<string, unknown>,
          added: fresh.map((l) => l.use.key),
          skipped,
          installedBy: userId,
        }),
      );

      return {
        template: { id: template.id, name: template.name },
        added: fresh.map((l) => l.definition.name),
        skipped: skipped.map(listName),
        pack,
        checkups: rows.length,
        examples,
        channels: plan.channels,
        documents: [],
      } satisfies InstallResult;
    });
    await this.installSentences(chatbotId, template.id, version);
    this.logger.info(
      `Template ${template.id} installed on chatbot ${chatbotId}: ${result.added.length} lists added, ${result.skipped.length} kept, pack ${result.pack.outcome}`,
    );
    return { result, plan };
  }

  /**
   * TE1 step 7: the template's rules, through the same save checks as the owner's screen. A rule
   * the bot already has (same key) is left as the owner set it; one a check refuses is skipped.
   */
  private async installSentences(
    chatbotId: string,
    templateId: string,
    version: number | null,
  ): Promise<void> {
    const wanted = templateSentences(templateId);
    if (!this.sentences || !wanted.length) return;
    const have = new Set(
      (await this.sentences.list(chatbotId)).map((s) => s.key),
    );
    for (const { key, def } of wanted) {
      if (have.has(key)) continue;
      const { saved, lints } = await this.sentences.save(chatbotId, {
        key,
        def,
        accept: true,
        origin: { template: templateId, version, block: `sentence:${key}` },
      });
      if (!saved) {
        this.logger.warn(
          `Template ${templateId} rule ${key} not saved on ${chatbotId}: ${lints.map((l) => l.code).join(', ')}`,
        );
      }
    }
  }

  private packOutcome(
    current: SafetyPackId | null,
    asked: SafetyPackId | null,
  ): PackOutcome {
    if (!asked) return { outcome: 'none' };
    if (!current) return { outcome: 'raised', pack: packFor(asked)!.name };
    const decision = packRequest(current, asked);
    const now = packFor(current)!.name;
    const wanted = packFor(asked)!.name;
    if (decision === 'apply') return { outcome: 'raised', pack: wanted };
    if (decision === 'cant_combine') {
      return {
        outcome: 'cant_combine',
        pack: now,
        asked: wanted,
        message: cantCombinePacksText(current, asked),
      };
    }
    if (current === asked) return { outcome: 'none' };
    return { outcome: 'kept', pack: now, asked: wanted };
  }

  // ---- read-outs -------------------------------------------------------------------------------

  /** Overview, How it works and Share: where it came from, and the examples left. */
  async originView(chatbotId: string): Promise<{
    template: TemplateOrigin | null;
    examples_left: ExamplesLeft;
  }> {
    await this.access.assert(chatbotId, ChatbotMemberRole.VIEWER);
    const [template, examples] = await Promise.all([
      this.originOf(chatbotId),
      this.examplesLeft(chatbotId),
    ]);
    return { template, examples_left: examples };
  }

  /** The template an assistant was set up from: the first one installed. */
  async originOf(
    chatbotId: string,
    m?: EntityManager,
  ): Promise<TemplateOrigin | null> {
    const [row] = (await (m ?? this.dataSource.manager).query(
      `SELECT template_id FROM chatbot_template_installs WHERE chatbot_id = $1
        ORDER BY installed_at ASC LIMIT 1`,
      [chatbotId],
    )) as { template_id: string }[];
    const found = row ? await this.registry.byId(row.template_id) : undefined;
    return found ? { id: found.template.id, name: found.template.name } : null;
  }

  /** Example entries still to replace: written by a template, never changed since. */
  async examplesLeft(chatbotId: string): Promise<ExamplesLeft> {
    const rows = (await this.dataSource.query(
      `SELECT c.key, c.name, count(*)::int AS count
         FROM collection_records r JOIN collections c ON c.id = r.collection_id
        WHERE r.chatbot_id = $1 AND r.deleted_at IS NULL AND c.deleted_at IS NULL
          AND r.version = 1 AND r.created_by->>'kind' = 'template'
          AND (r.created_by->>'example')::boolean IS TRUE
        GROUP BY c.key, c.name ORDER BY c.name`,
      [chatbotId],
    )) as { key: string; name: string; count: number }[];
    return {
      total: rows.reduce((n, r) => n + r.count, 0),
      lists: rows,
    };
  }

  // ---- helpers ---------------------------------------------------------------------------------

  private async templateOrRefuse(
    id: string,
  ): Promise<{ template: UseCaseTemplate; version: number | null }> {
    const found = await this.registry.byId(id);
    if (!found) {
      throw new BadRequestException({
        errorCode: 'unknown_template',
        message: 'That template isn’t available.',
      });
    }
    return { template: found.template, version: found.version };
  }

  private async draftOf(chatbotId: string): Promise<BotDraftEntity | null> {
    const [row] = (await this.dataSource.query(
      `SELECT id FROM bot_drafts WHERE chatbot_id = $1 ORDER BY "updatedAt" DESC LIMIT 1`,
      [chatbotId],
    )) as { id: string }[];
    return row ? this.drafts.findById(row.id) : null;
  }
}

/** A list's name by key. */
function listName(key: string): string {
  return listDefinition(key)?.name ?? key;
}

/** The owner's notes with these lines added once each. */
/** UX3 (U2): the setup questions answered later from Your answers, in the install's answers. */
export const ANSWERED_LATER_KEY = '_answered_later';

export function withNotes(notes: string, lines: string[]): string {
  const have = notes ?? '';
  const add = lines.filter((line) => !have.includes(line));
  return [have.trim(), ...add].filter(Boolean).join('\n');
}

/** RX1 H3: setup's answers that were read from the owner's pages, not typed (`ReadThenAsk`). */
export const READ_KEY = '_read';

/**
 * RX1 H5: where a list came from, written where it is made (the plan card, Put back and the
 * blueprint read it). Before, only migration AddBlueprintBlocks wrote it, once.
 */
async function writeProvenance(
  m: EntityManager,
  chatbotId: string,
  key: string,
  templateId: string,
  version: number | null,
): Promise<void> {
  await m.query(
    `UPDATE collections
        SET settings = settings || jsonb_build_object('from', jsonb_build_object(
              'template', $3::text, 'version', $4::int, 'block', 'table:' || key))
      WHERE chatbot_id = $1 AND key = $2 AND deleted_at IS NULL`,
    [chatbotId, key, templateId, version],
  );
}

/** Whether the template's helpline answer was read from the owner's pages (left as found). */
function readFromSources(
  template: UseCaseTemplate,
  answers: SetupAnswers & Record<string, unknown>,
): boolean {
  const read = Array.isArray(answers[READ_KEY])
    ? (answers[READ_KEY] as string[])
    : [];
  return template.setup.some(
    (q) => q.fills.some((f) => f.to === 'helpline') && read.includes(q.key),
  );
}

/**
 * RX1 H3 (decision 1): the helpline settings a setup answer writes. A number the owner typed is
 * theirs, confirmed, and also how people reach a person (one field to the owner). One read from
 * their pages waits for their confirmation (Q4 G7) and is not carried into the contact.
 */
export function helplineFromAnswer(
  settings: ChatbotSettingsOverride,
  numbers: string,
  typed: boolean,
): Partial<ChatbotSettingsOverride> {
  if (!typed) {
    return {
      helplineNumbers: numbers,
      helplineSource: 'template',
      helplineConfirmedAt: null,
    };
  }
  const phone = phoneIn(numbers);
  const contact = settings.humanContact ?? {};
  const out: Partial<ChatbotSettingsOverride> = {
    helplineNumbers: numbers,
    helplineSource: 'owner',
    helplineConfirmedAt: new Date().toISOString(),
  };
  // Only a number the contact's own rule accepts: a shorter helpline stays a helpline, and
  // go-live asks how to reach a person. One it refuses would block every later settings save.
  if (
    phone &&
    !contact.phone?.trim() &&
    !validateHumanContact({ ...contact, phone })
  ) {
    out.humanContact = { ...contact, phone };
  }
  return out;
}

/** The phone number in `answer` is in the owner's own words (the chat they typed). */
function ownWords(answer: string, personWords: string): boolean {
  const phone = phoneIn(answer);
  if (!phone) return false;
  return personWords.replace(/\D/g, '').includes(phone.replace(/\D/g, ''));
}

/** A setup answer in the shape its question asks for, or null when there is none. */
function answerFor(
  question: UseCaseTemplate['setup'][number],
  value: SetupAnswer,
): SetupAnswer | null {
  if (question.kind === 'yes_no') {
    if (typeof value === 'boolean') return value;
    const t = String(value).trim().toLowerCase();
    if (/^(yes|y|haan|ha|han|true|हाँ|हां)$/.test(t)) return true;
    if (/^(no|n|nahi|nahin|false|नहीं)$/.test(t)) return false;
    return null;
  }
  if (question.kind === 'choices') {
    const list = (Array.isArray(value) ? value : String(value).split(','))
      .map((v) => String(v).trim())
      .filter(Boolean);
    const known = question.choices?.length
      ? list.filter((v) => question.choices!.includes(v))
      : list;
    return known.length ? known.slice(0, 10) : null;
  }
  const text = (Array.isArray(value) ? value.join('\n') : String(value))
    .trim()
    .slice(0, 2000);
  return text || null;
}

/** RX1 H9: exact answers from setup added once each (by question); the owner's own stay. */
export function withExactAnswers(
  have: ExactAnswer[] | undefined,
  items: InstallPlan['exactAnswers'],
): ExactAnswer[] {
  const out = [...(have ?? [])];
  for (const item of items) {
    const at = out.findIndex(
      (e) => e.question.trim().toLowerCase() === item.question.toLowerCase(),
    );
    const next: ExactAnswer = {
      id: at >= 0 ? out[at].id : randomUUID(),
      question: item.question,
      wordings: item.wordings,
      answers: { en: item.answer.slice(0, 2000) },
      on: true,
      origin: 'owner',
    };
    if (at >= 0) out[at] = next;
    else out.push(next);
  }
  return out;
}

/**
 * FX15 D-12: an untouched template example with the owner's entry's title ("Cheque" in Ways to
 * give) is removed once the owner's own is in, so the list holds theirs, not both.
 */
async function replaceExample(
  m: EntityManager,
  chatbotId: string,
  listKey: string,
  values: Record<string, unknown>,
): Promise<void> {
  const titleField = listDefinition(listKey)?.settings?.title_field;
  const title = titleField ? values[titleField] : undefined;
  if (!titleField || typeof title !== 'string' || !title.trim()) return;
  await m.query(
    `UPDATE collection_records r SET deleted_at = now()
       FROM collections c
      WHERE c.id = r.collection_id AND c.chatbot_id = $1 AND c.key = $2
        AND c.deleted_at IS NULL AND r.deleted_at IS NULL
        AND COALESCE(r.created_by, '{}'::jsonb) @> '{"example": true}'::jsonb
        AND r.version <= 1
        AND lower(trim(r.data->>$3)) = lower(trim($4))`,
    [chatbotId, listKey, titleField, title],
  );
}
