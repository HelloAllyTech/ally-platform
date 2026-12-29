import { DataSource } from 'typeorm';
import { TemplateUpgradeService } from 'src/assistant-copilot/upgrade/template-upgrade.service';
import { BotDraftService } from 'src/bot-draft/service/bot-draft.service';
import { BotDraftSessionService } from 'src/bot-draft/service/bot-draft-session.service';
import { ONBOARDING_COPY } from 'src/bot-draft/copy/onboarding-copy';
import { answersOf } from 'src/bot-draft/templates/template-answers';
import { TemplateService } from 'src/bot-draft/templates/template.service';
import { BotImageService } from 'src/chatbot/bot-image/bot-image.service';
import {
  MediaLibraryService,
  type MediaPatch,
} from 'src/chatbot/media/media-library.service';
import type {
  CopilotBotsDeps,
  CopilotMediaDeps,
  CopilotTemplateCard,
} from '../copilot-deps';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { PermissionsService } from 'src/authorization/service/permissions.service';
import { BotPageAccessService } from 'src/chatbot/bot-page/bot-page-access.service';
import { BotPageService } from 'src/chatbot/bot-page/bot-page.service';
import type { UpdateBotPageBrandDto } from 'src/chatbot/dto/bot-image.dto';
import type { UpdateBotPageDto } from 'src/chatbot/dto/bot-page.dto';
import { BotPageAccessKind } from 'src/chatbot/enum/bot-page.enum';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ListDefinitionsService } from 'src/chatbot/lists/list-definitions.service';
import { ListOwnerService } from 'src/chatbot/lists/list-owner.service';
import { SourcesService } from 'src/bot-draft/home/sources.service';
import { ChatbotService } from 'src/chatbot/service/chatbot.service';
import { ChatbotSharingService } from 'src/chatbot/sharing/chatbot-sharing.service';
import { KbBookService } from 'src/knowledge-base/book/kb-book.service';
import { KbDocumentSourceType } from 'src/knowledge-base/enum/knowledge-base.enum';
import { ListRecordsService } from 'src/chatbot/lists/list-records.service';
import type { ListActor, ListRecordView } from 'src/chatbot/lists/list-types';
import { RulesOwnerService } from 'src/chatbot/sentences/rules-owner.service';
import { SentencesService } from 'src/chatbot/sentences/sentences.service';
import { ruleText } from 'src/chatbot/sentences/words';
import { Chatbot } from 'src/chatbot/entity/chatbot.entity';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import { ShelfAddService } from 'src/shelf/shelf-add.service';
import { ChecklistService } from 'src/bot-draft/home/checklist.service';
import { HomeListsService } from 'src/bot-draft/home/home-lists.service';
import { ShelfService, type SaveRef } from 'src/shelf/shelf.service';
import { SHELF_PART_KINDS } from 'src/shelf/part-format';
import { helpersEnabled, shelfEnabled } from 'src/shelf/shelf-switch';
import { sessionsEnabled } from 'src/chatbot/safety/switches';
import type {
  CopilotListsDeps,
  CopilotPageDeps,
  CopilotRulesDeps,
  CopilotShelfDeps,
  CopilotChecklistDeps,
  CopilotQuickRepliesDeps,
  CopilotSource,
  CopilotSourcesDeps,
  CopilotListRow,
  CopilotListRowsDeps,
  CopilotSafetyDeps,
  CopilotQuickReply,
  CopilotBookDeps,
  CopilotGapsDeps,
  CopilotSetupAnswer,
  CopilotSetupAnswersDeps,
} from '../copilot-deps';

import { KbBookRegroupService } from 'src/knowledge-base/book/kb-book-regroup.service';
import { GapsService } from 'src/bot-draft/gaps/gaps.service';
import { AssistantHomeService } from 'src/bot-draft/home/assistant-home.service';
import { SafetyRulesService } from 'src/bot-draft/home/safety-rules.service';
import { CrisisSuiteService } from 'src/bot-draft/checkup/crisis-suite.service';
import { SAFETY_PACKS } from 'src/bot-draft/safety-pack/safety-packs';
import { TemplateRegistryService } from 'src/bot-draft/templates/template-registry.service';
import { ChatbotExactAnswersService } from 'src/chatbot/exact-answers/chatbot-exact-answers.service';

/** Setup answers that fill a crisis-near part: the helpline, the safety pack, the care team. */
const SAFETY_FILLS = ['helpline', 'pack', 'care_team'];

/**
 * AF2 step 4: the screens' own services behind the screen tools, live. Each call checks the
 * person's access first, as the screen's controller does (a viewer reads, an editor changes).
 */
@Injectable()
export class CopilotLiveScreens {
  constructor(
    @Optional() private readonly access?: ChatbotAccessService,
    @Optional() private readonly definitions?: ListDefinitionsService,
    @Optional() private readonly owner?: ListOwnerService,
    @Optional() private readonly pages?: BotPageService,
    @Optional() private readonly pageAccess?: BotPageAccessService,
    @Optional() private readonly sentences?: SentencesService,
    @Optional() private readonly rulesOwner?: RulesOwnerService,
    @Optional() private readonly shelfService?: ShelfService,
    @Optional() private readonly shelfAdder?: ShelfAddService,
    @Optional() private readonly checklistService?: ChecklistService,
    @Optional() private readonly homeLists?: HomeListsService,
    @Optional() private readonly toggles?: FeatureToggleService,
    @Optional() private readonly permissions?: PermissionsService,
    @Optional() private readonly templateService?: TemplateService,
    @Optional() private readonly upgrades?: TemplateUpgradeService,
    @Optional() private readonly drafts?: BotDraftService,
    @Optional() private readonly draftSession?: BotDraftSessionService,
    @Optional() private readonly library?: MediaLibraryService,
    @Optional() private readonly botImages?: BotImageService,
    @Optional() private readonly dataSource?: DataSource,
    @Optional() private readonly records?: ListRecordsService,
    @Optional() private readonly chatbotDocs?: ChatbotService,
    @Optional() private readonly book?: KbBookService,
    @Optional() private readonly sharing?: ChatbotSharingService,
    @Optional() private readonly siteSources?: SourcesService,
    @Optional() private readonly regroupService?: KbBookRegroupService,
    @Optional() private readonly gapsService?: GapsService,
    @Optional() private readonly homeService?: AssistantHomeService,
    @Optional() private readonly safetyRules?: SafetyRulesService,
    @Optional() private readonly crisisSuite?: CrisisSuiteService,
    @Optional() private readonly templateRegistry?: TemplateRegistryService,
    @Optional()
    private readonly exactAnswersService?: ChatbotExactAnswersService,
    @Optional() private readonly careDb?: DataSource,
  ) {}

  /**
   * Knowledge → Sources: the book's sources, and the website's pages as the Sources list shows
   * them (a page taken away keeps its event, for Undo). The routes' gates: membership, the bot
   * switch and its permission.
   */
  sources(): CopilotSourcesDeps | null {
    const { access, book, chatbotDocs, sharing, siteSources, drafts } = this;
    if (
      !access ||
      !book ||
      !chatbotDocs ||
      !sharing ||
      !siteSources ||
      !drafts ||
      !this.toggles ||
      !this.permissions
    )
      return null;
    const gate = async (chatbotId: string, userId: number, edit: boolean) => {
      await access.assert(
        chatbotId,
        edit ? ChatbotMemberRole.EDITOR : ChatbotMemberRole.VIEWER,
        userId,
      );
      await this.assertReplies(
        userId,
        edit ? PERMISSIONS.EDIT_WHATSAPP_BOT : PERMISSIONS.VIEW_WHATSAPP_BOT,
      );
    };
    const list = async (chatbotId: string): Promise<CopilotSource[]> => {
      const [docs, pages] = await Promise.all([
        book.sources(chatbotId),
        siteSources.list(chatbotId),
      ]);
      const read = new Set(pages.filter((p) => !p.removed).map((p) => p.url));
      const gone = new Map(
        pages.filter((p) => p.removed).map((p) => [p.url, p]),
      );
      const out: CopilotSource[] = docs.map((d) => {
        const removed = d.sourceUrl ? gone.get(d.sourceUrl) : undefined;
        if (d.sourceUrl) gone.delete(d.sourceUrl);
        const kind: CopilotSource['kind'] =
          d.sourceType === KbDocumentSourceType.MANUAL
            ? 'typed'
            : d.shared
              ? 'shared'
              : d.sourceUrl && (read.has(d.sourceUrl) || removed)
                ? 'website_page'
                : d.sourceType === KbDocumentSourceType.URL
                  ? 'page'
                  : d.sourceType === KbDocumentSourceType.PASTE
                    ? 'text'
                    : 'file';
        return {
          id: d.id,
          title: d.title,
          kind,
          url: d.sourceUrl,
          status: String(d.status),
          lastReadAt: d.lastSyncedAt
            ? new Date(d.lastSyncedAt).toISOString()
            : null,
          archived: d.archived,
          removed: !!removed,
          eventId: removed?.eventId ?? null,
          canReread: d.actions.resync,
          canRemove: d.actions.remove,
        };
      });
      // A removed page whose document the book no longer lists: still one to bring back.
      for (const p of gone.values())
        out.push({
          id: `page:${p.url}`,
          title: p.title ?? p.url,
          kind: 'website_page',
          url: p.url,
          status: 'ready',
          lastReadAt: null,
          archived: false,
          removed: true,
          eventId: p.eventId,
          canReread: false,
          canRemove: false,
        });
      return out;
    };
    /** The document a write added: the one the list didn't have before. */
    const added = async (
      chatbotId: string,
      write: () => Promise<{ id: string }[]>,
    ) => {
      const was = new Set(
        (await chatbotDocs.listDocuments(chatbotId)).map((d) => d.id),
      );
      const now = await write();
      const fresh = now.find((d) => !was.has(d.id));
      if (!fresh) throw new NotFoundException('The new source was not found.');
      return fresh.id;
    };
    return {
      list: async (chatbotId, userId) => {
        await gate(chatbotId, userId, false);
        return list(chatbotId);
      },
      pool: async (chatbotId, userId) => {
        await gate(chatbotId, userId, false);
        return (await sharing.listCurated()).map((d) => ({
          id: d.id,
          title: d.title,
        }));
      },
      addText: async (chatbotId, userId, doc) => {
        await gate(chatbotId, userId, true);
        return added(chatbotId, () =>
          chatbotDocs.addOwnDocument(chatbotId, {
            title: doc.title,
            sourceType: KbDocumentSourceType.PASTE,
            text: doc.text,
          } as never),
        );
      },
      addPage: async (chatbotId, userId, page) => {
        await gate(chatbotId, userId, true);
        return added(chatbotId, () =>
          chatbotDocs.addOwnDocument(chatbotId, {
            title: page.title,
            sourceType: KbDocumentSourceType.URL,
            sourceUrl: page.url,
          } as never),
        );
      },
      addFromPool: async (chatbotId, userId, documentId) => {
        await gate(chatbotId, userId, true);
        return (await sharing.addFromPool(chatbotId, documentId, userId))
          .documentIds;
      },
      rename: async (chatbotId, userId, id, title) => {
        await gate(chatbotId, userId, true);
        await chatbotDocs.updateOwnDocument(chatbotId, id, { title });
      },
      remove: async (chatbotId, userId, id) => {
        await gate(chatbotId, userId, true);
        const doc = (await list(chatbotId)).find((s) => s.id === id);
        // A page read from the website: the Sources list's own removal, which Undo reverses.
        if (doc?.kind === 'website_page' && doc.url && !doc.removed) {
          const { eventId } = await siteSources.remove(chatbotId, doc.url);
          return { eventId };
        }
        await book.remove(chatbotId, userId, id);
        return { eventId: null };
      },
      restore: async (chatbotId, userId, eventId) => {
        await gate(chatbotId, userId, true);
        await siteSources.restore(chatbotId, eventId);
      },
      reread: async (chatbotId, userId, id) => {
        await gate(chatbotId, userId, true);
        await book.resync(chatbotId, userId, id);
      },
      crawlFailed: async (chatbotId, userId) => {
        await gate(chatbotId, userId, false);
        return (
          (await drafts.findByChatbot(chatbotId))?.crawl?.status === 'failed'
        );
      },
      forgetFailed: async (chatbotId, userId) => {
        await gate(chatbotId, userId, true);
        return (await siteSources.forgetFailedSite(chatbotId)).forgotten;
      },
    };
  }

  /**
   * New draft bots and templates, as "Create new bot" and Tools make them: the bot switch and its
   * edit permission. A new bot is a draft (never live); the services check the bot role.
   */
  bots(): CopilotBotsDeps | null {
    const { access, templateService: templates, upgrades, drafts } = this;
    const db = this.dataSource;
    if (!access || !templates || !upgrades || !drafts || !db) return null;
    if (!this.toggles || !this.permissions) return null;
    const edit = (userId: number) =>
      this.assertReplies(userId, PERMISSIONS.EDIT_WHATSAPP_BOT);
    const names = async () =>
      new Map((await templates.served()).map((t) => [t.id, t.name]));
    return {
      mine: async (userId) => {
        const rows = (await db.query(
          `SELECT c.name FROM chatbots c
             JOIN chatbot_members m ON m.chatbot_id = c.id
            WHERE m.user_id = $1 AND m.role = $2`,
          [userId, ChatbotMemberRole.OWNER],
        )) as { name: string }[];
        return rows.map((r) => r.name);
      },
      create: async (userId, input) => {
        await edit(userId);
        const draft = await drafts.create({
          name: input.name,
          description: input.description,
        });
        const withOwner = await drafts.appendTranscript(draft, [
          { role: 'builder', text: ONBOARDING_COPY.opening },
          { role: 'owner', text: input.description },
        ] as never);
        if (input.template)
          await templates.installOnDraft(
            withOwner,
            input.template,
            answersOf(input.answers ?? {}),
          );
        // In the background, as "Create new bot" does: What we learned fills as it reads.
        void this.draftSession
          ?.learnFromDescription(draft.id, input.description)
          .catch(() => undefined);
        return { chatbotId: draft.chatbotId ?? null, name: input.name };
      },
      catalogue: async (chatbotId, userId) => {
        await access.assert(chatbotId, ChatbotMemberRole.VIEWER, userId);
        await this.assertReplies(userId, PERMISSIONS.VIEW_WHATSAPP_BOT);
        const { groups } = await templates.catalogueFor(chatbotId);
        return groups.flatMap((g) =>
          g.templates.map(
            (t): CopilotTemplateCard => ({
              id: t.id,
              name: t.name,
              one_liner: t.one_liner,
              lists: t.lists.map((l) => ({ name: l.name, has: l.has })),
              setup: t.setup.map((q) => ({ key: q.key, ask: q.ask })),
            }),
          ),
        );
      },
      installed: async (chatbotId, userId) => {
        await access.assert(chatbotId, ChatbotMemberRole.VIEWER, userId);
        const rows = (await db.query(
          `SELECT DISTINCT template_id FROM chatbot_template_installs WHERE chatbot_id = $1`,
          [chatbotId],
        )) as { template_id: string }[];
        const named = await names();
        return rows.map((r) => named.get(r.template_id) ?? r.template_id);
      },
      install: async (chatbotId, userId, templateId, answers) => {
        await access.assert(chatbotId, ChatbotMemberRole.OWNER, userId);
        await edit(userId);
        const done = await templates.installOnAssistant(
          chatbotId,
          templateId,
          answersOf(answers),
        );
        return { added: done.added, skipped: done.skipped };
      },
      upgradeView: async (chatbotId, userId) => {
        await edit(userId);
        const view = await upgrades.view(chatbotId, userId);
        if (!view.available) return { available: false };
        return {
          available: true,
          name: view.template.name,
          from: view.from,
          to: view.to,
          changes: view.changes.map((c) => ({
            part: c.part,
            label: c.label,
            edited: c.edited,
          })),
        };
      },
      upgrade: async (chatbotId, userId, choices) => {
        await edit(userId);
        const done = await upgrades.apply(chatbotId, userId, choices as never);
        if (done.failed.length)
          throw new ForbiddenException(
            done.failed.map((f) => `${f.label}: ${f.message}`).join(' '),
          );
      },
    };
  }

  /** The Media screen and the chat page's images: a member reads, an editor changes. */
  media(): CopilotMediaDeps | null {
    const { access, library, botImages: images } = this;
    if (!access || !library || !images || !this.toggles || !this.permissions)
      return null;
    const gate = async (chatbotId: string, userId: number, edit: boolean) => {
      await access.assert(
        chatbotId,
        edit ? ChatbotMemberRole.EDITOR : ChatbotMemberRole.VIEWER,
        userId,
      );
      await this.assertReplies(
        userId,
        edit ? PERMISSIONS.EDIT_WHATSAPP_BOT : PERMISSIONS.VIEW_WHATSAPP_BOT,
      );
    };
    const imageOf = (i: {
      id: string;
      kind: string;
      alt: string;
      fileName: string;
    }) => ({
      id: i.id,
      kind: String(i.kind),
      alt: i.alt ?? '',
      fileName: i.fileName,
    });
    return {
      files: async (chatbotId, userId) => {
        await gate(chatbotId, userId, false);
        const { items } = await library.list(chatbotId);
        return items.map((f) => ({
          id: f.id,
          kind: String(f.kind),
          title: f.title,
          sendWhen: f.sendWhen ?? '',
          caption: f.caption ?? null,
          altText: f.altText ?? null,
          languages: f.languages ?? [],
          active: !!f.active,
          status: f.status,
        }));
      },
      documents: async (chatbotId, userId) => {
        await gate(chatbotId, userId, false);
        return (await library.documents(chatbotId)).map((d) => ({
          id: d.id,
          title: d.title,
          isPdf: d.isPdf,
          alreadyAdded: d.alreadyAdded,
        }));
      },
      edit: async (chatbotId, userId, id, patch) => {
        await gate(chatbotId, userId, true);
        await library.update(chatbotId, id, patch as MediaPatch);
      },
      remove: async (chatbotId, userId, id) => {
        await gate(chatbotId, userId, true);
        await library.remove(chatbotId, id);
      },
      restore: async (chatbotId, userId, id) => {
        await gate(chatbotId, userId, true);
        await library.restore(chatbotId, id);
      },
      fromDocument: async (chatbotId, userId, documentId) => {
        await gate(chatbotId, userId, true);
        const added = await library.fromDocument(chatbotId, documentId, userId);
        return { id: added.id };
      },
      images: async (chatbotId, userId) => {
        await gate(chatbotId, userId, false);
        return (await images.list(chatbotId)).map(imageOf);
      },
      image: async (chatbotId, userId, id) => {
        await gate(chatbotId, userId, false);
        try {
          const view = await images.get(chatbotId, id);
          return String(view.status) === 'attached' ? null : imageOf(view);
        } catch {
          return null;
        }
      },
      setAlt: async (chatbotId, userId, id, alt) => {
        await gate(chatbotId, userId, true);
        await images.setAlt(chatbotId, id, alt);
      },
      detachImage: async (chatbotId, userId, id) => {
        await gate(chatbotId, userId, true);
        await images.detach(chatbotId, id);
      },
      restoreImage: async (chatbotId, userId, id) => {
        await gate(chatbotId, userId, true);
        await images.restore(chatbotId, id);
      },
    };
  }

  /**
   * A list's entries with no person behind them: made by the owner, a teammate, an import or a
   * template, with no contact. The Lists screen's gates: the bot switch and its permission.
   */
  listRows(): CopilotListRowsDeps | null {
    const { access, owner, records } = this;
    if (!access || !owner || !records || !this.toggles || !this.permissions)
      return null;
    const as = (userId: number): ListActor => ({ kind: 'user', userId });
    const gate = async (chatbotId: string, userId: number, edit: boolean) => {
      const { chatbot } = await access.assert(
        chatbotId,
        edit ? ChatbotMemberRole.EDITOR : ChatbotMemberRole.VIEWER,
        userId,
      );
      await this.assertReplies(
        userId,
        edit ? PERMISSIONS.EDIT_WHATSAPP_BOT : PERMISSIONS.VIEW_WHATSAPP_BOT,
      );
      return chatbot;
    };
    const unpeopled = (r: ListRecordView) =>
      !r.contact_id && !!r.created_by && r.created_by.kind !== 'agent';
    const all = async (
      chatbotId: string,
      userId: number,
      list: string,
      includeDeleted = false,
    ) => {
      const out: ListRecordView[] = [];
      let cursor: string | undefined;
      // Up to 500 entries (repeat's own most at a time); a longer list is read on its screen.
      for (let page = 0; page < 5; page++) {
        const got = await records.query(chatbotId, list, as(userId), {
          limit: 100,
          cursor,
          includeDeleted,
        });
        out.push(...got.records);
        if (!got.next_cursor) break;
        cursor = got.next_cursor;
      }
      return out;
    };
    const labels = async (chatbotId: string, list: string) => {
      const lists = await this.definitions!.listLists(chatbotId);
      const found = lists.find((l) => l.key === list);
      return new Map((found?.fields ?? []).map((f) => [f.key, f.label]));
    };
    const rowOf = (
      r: ListRecordView,
      label: Map<string, string>,
    ): CopilotListRow => ({
      id: r.id,
      version: r.version,
      title: r.title,
      data: r.data,
      display: Object.fromEntries(
        Object.entries(r.display).map(([k, v]) => [label.get(k) ?? k, v]),
      ),
      example: !!r.created_by?.example,
    });
    return {
      rows: async (chatbotId, userId, list) => {
        await gate(chatbotId, userId, false);
        const label = await labels(chatbotId, list);
        const rows = (await all(chatbotId, userId, list)).filter(
          (r) => !r.deleted_at && unpeopled(r),
        );
        return { rows: rows.map((r) => rowOf(r, label)) };
      },
      removed: async (chatbotId, userId, list, ids) => {
        await gate(chatbotId, userId, false);
        const label = await labels(chatbotId, list);
        return (await all(chatbotId, userId, list, true))
          .filter((r) => r.deleted_at && unpeopled(r) && ids.includes(r.id))
          .map((r) => rowOf(r, label));
      },
      add: async (chatbotId, userId, list, data, dryRun) => {
        await gate(chatbotId, userId, true);
        const { record } = await records.create(
          chatbotId,
          list,
          as(userId),
          data,
          {
            dryRun,
          },
        );
        return rowOf(record, await labels(chatbotId, list));
      },
      edit: async (chatbotId, userId, list, id, data, version, dryRun) => {
        await gate(chatbotId, userId, true);
        const { record } = await records.update(
          chatbotId,
          list,
          as(userId),
          id,
          data,
          version,
          { dryRun },
        );
        return rowOf(record, await labels(chatbotId, list));
      },
      remove: async (chatbotId, userId, list, id) => {
        await gate(chatbotId, userId, true);
        await records.delete(chatbotId, list, as(userId), id);
      },
      restore: async (chatbotId, userId, list, id) => {
        await gate(chatbotId, userId, true);
        await records.restore(chatbotId, list, as(userId), id);
      },
      repeat: async (chatbotId, userId, list, input, dryRun) => {
        const chatbot = await gate(chatbotId, userId, true);
        const done = await owner.repeat(chatbot, list, as(userId), {
          ...input,
          dry_run: dryRun,
        } as never);
        return { count: done.count, first: done.first };
      },
    };
  }

  /** The Quick replies screen's own gates: its switch, and the permission it asks for. */
  private async assertReplies(userId: number, permission: string) {
    const [keys, held] = await Promise.all([
      this.toggles!.getEnabledKeys(userId),
      this.permissions!.getUserPermissions(userId),
    ]);
    if (
      !keys.includes(FeatureToggleKey.WHATSAPP_BOT) ||
      !held.includes(permission)
    )
      throw new ForbiddenException('Quick replies are not open to you.');
  }

  /** The home's quick replies: a member reads, an editor changes (the list's own lock rules). */
  quickReplies(): CopilotQuickRepliesDeps | null {
    const { access, homeLists: lists } = this;
    if (!access || !lists || !this.toggles || !this.permissions) return null;
    return {
      read: async (chatbotId, userId) => {
        await access.assert(chatbotId, ChatbotMemberRole.VIEWER, userId);
        await this.assertReplies(
          userId,
          PERMISSIONS.VIEW_WHATSAPP_BOT_TEMPLATES,
        );
        const { items, version } = await lists.read(chatbotId, 'quickReplies');
        return { items: items as unknown as CopilotQuickReply[], version };
      },
      change: async (chatbotId, userId, change) => {
        await access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
        await this.assertReplies(
          userId,
          PERMISSIONS.EDIT_WHATSAPP_BOT_TEMPLATES,
        );
        await lists.change(chatbotId, 'quickReplies', change);
      },
    };
  }

  /** The checklist's two owner ticks: a member reads them, an editor ticks one. */
  checklist(): CopilotChecklistDeps | null {
    const { access, checklistService: checklist } = this;
    if (!access || !checklist) return null;
    return {
      marks: async (chatbotId, userId) => {
        await access.assert(chatbotId, ChatbotMemberRole.VIEWER, userId);
        return checklist.marks(chatbotId);
      },
      mark: async (chatbotId, userId, mark) => {
        await access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
        await checklist.mark(chatbotId, mark);
      },
    };
  }

  /** The shelf: off (null) while `MESH_SHELF_ENABLED` is, as its routes are 404. */
  shelf(): CopilotShelfDeps | null {
    const { access, shelfService: shelf, shelfAdder: adder } = this;
    if (!access || !shelf || !adder || !shelfEnabled()) return null;
    const bot = async (
      chatbotId: string,
      userId: number,
      can: ChatbotCapability,
    ): Promise<Chatbot> => {
      const { chatbot } = await access.assertCan(chatbotId, can, userId);
      return chatbot;
    };
    return {
      cards: async (chatbotId, userId) => {
        const chatbot = await bot(chatbotId, userId, ChatbotCapability.VIEW);
        const cards = await shelf.shelfFor(chatbot, {
          kinds: SHELF_PART_KINDS.filter(
            (k) => k !== 'helper' || helpersEnabled(),
          ),
          sessions: sessionsEnabled(),
        });
        return cards.map((c) => ({
          id: c.id,
          title: c.title,
          kind: c.kind,
          description: c.description,
          official: c.labels.official,
          yours: c.labels.yours,
        }));
      },
      inUse: async (chatbotId, userId) => {
        await bot(chatbotId, userId, ChatbotCapability.VIEW);
        const [uses, waiting] = await Promise.all([
          shelf.liveTitles(chatbotId),
          adder.waiting(chatbotId),
        ]);
        return {
          titles: uses,
          waiting: waiting.map((w) => ({
            index: w.index,
            title: w.title,
            kind: w.kind,
            partId: w.partId,
          })),
        };
      },
      preview: async (chatbotId, userId, partId) => {
        await bot(chatbotId, userId, ChatbotCapability.BUILD);
        const p = await adder.preview(chatbotId, partId);
        return {
          clashes: p.clashes,
          needsAnswers: p.needsAnswers,
          waitsForPublish: p.waitsForPublish,
        };
      },
      add: async (chatbotId, userId, partId) => {
        await bot(chatbotId, userId, ChatbotCapability.BUILD);
        return adder.add(chatbotId, partId, userId);
      },
      removeWaiting: async (chatbotId, userId, index) => {
        await bot(chatbotId, userId, ChatbotCapability.BUILD);
        await adder.removeWaiting(chatbotId, index);
      },
      savable: async (chatbotId, userId) =>
        shelf.savable(await bot(chatbotId, userId, ChatbotCapability.BUILD)),
      save: async (chatbotId, userId, ref, title) => {
        const chatbot = await bot(chatbotId, userId, ChatbotCapability.BUILD);
        const out = await shelf.saveFromBot(
          chatbot,
          ref as SaveRef,
          userId,
          title,
        );
        return {
          saved: Boolean(out.part),
          problems: out.problems.map((p) => p.message),
        };
      },
    };
  }

  /** The Rules screen: off (null) while `ASSISTANT_SENTENCES_ENABLED` is, as its routes are 404. */
  rules(): CopilotRulesDeps | null {
    const { access, sentences, rulesOwner } = this;
    if (!access || !sentences || !rulesOwner || !rulesOwner.enabled())
      return null;
    const edit = (chatbotId: string, userId: number) =>
      access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
    return {
      list: async (chatbotId, userId) => {
        await access.assert(chatbotId, ChatbotMemberRole.VIEWER, userId);
        return (await sentences.list(chatbotId)).map((r) => ({
          key: r.key,
          def: r.def,
          on: r.on,
          hard: r.hard,
          text: ruleText(r.def),
        }));
      },
      check: async (chatbotId, userId, input) => {
        await edit(chatbotId, userId);
        return sentences.check(chatbotId, input);
      },
      save: async (chatbotId, userId, input) => {
        await edit(chatbotId, userId);
        return sentences.save(chatbotId, input);
      },
      setOn: async (chatbotId, userId, key, on) => {
        await edit(chatbotId, userId);
        await sentences.setOn(chatbotId, key, on);
      },
      remove: async (chatbotId, userId, key) => {
        await edit(chatbotId, userId);
        await sentences.remove(chatbotId, key);
      },
      checkInstruction: async (chatbotId, userId, text) => {
        const { chatbot } = await edit(chatbotId, userId);
        return rulesOwner.checkInstruction(chatbot, text);
      },
    };
  }

  lists(): CopilotListsDeps | null {
    const { access, definitions, owner } = this;
    if (!access || !definitions || !owner || !this.toggles || !this.permissions)
      return null;
    // The Lists screen's own gates: membership, the bot switch and its permission.
    const edit = async (chatbotId: string, userId: number) => {
      await access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
      await this.assertReplies(userId, PERMISSIONS.EDIT_WHATSAPP_BOT);
    };
    return {
      all: async (chatbotId, userId) => {
        const { chatbot } = await access.assert(
          chatbotId,
          ChatbotMemberRole.VIEWER,
          userId,
        );
        await this.assertReplies(userId, PERMISSIONS.VIEW_WHATSAPP_BOT);
        return owner.decorate(chatbot, await definitions.listLists(chatbotId));
      },
      create: async (chatbotId, userId, input) => {
        await edit(chatbotId, userId);
        return definitions.createList(chatbotId, input);
      },
      remove: async (chatbotId, userId, key) => {
        await edit(chatbotId, userId);
        return definitions.deleteList(chatbotId, key);
      },
      update: async (chatbotId, userId, key, patch) => {
        await edit(chatbotId, userId);
        return definitions.updateList(chatbotId, key, patch);
      },
      addField: async (chatbotId, userId, key, field) => {
        await edit(chatbotId, userId);
        return definitions.addField(chatbotId, key, field);
      },
      updateField: async (chatbotId, userId, key, fieldKey, patch) => {
        await edit(chatbotId, userId);
        return definitions.updateField(chatbotId, key, fieldKey, patch);
      },
      archiveField: async (chatbotId, userId, key, fieldKey) => {
        await edit(chatbotId, userId);
        return definitions.archiveField(chatbotId, key, fieldKey);
      },
      addRule: async (chatbotId, userId, key, rule) => {
        await edit(chatbotId, userId);
        return definitions.addRule(chatbotId, key, rule);
      },
      removeRule: async (chatbotId, userId, key, ruleId) => {
        await edit(chatbotId, userId);
        return definitions.removeRule(chatbotId, key, ruleId);
      },
      setAbilities: async (chatbotId, userId, key, change) => {
        await edit(chatbotId, userId);
        return owner.setAbilities(chatbotId, key, change);
      },
    };
  }

  page(): CopilotPageDeps | null {
    const { access, pages, pageAccess } = this;
    if (!access || !pages || !pageAccess) return null;
    const edit = async (chatbotId: string, userId: number) =>
      (await access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId))
        .chatbot;
    const pageRow = async (chatbotId: string) => {
      const row = await pages.findForChatbot(chatbotId);
      if (!row) {
        throw new NotFoundException(
          'Save the chat page first, then add people.',
        );
      }
      return row;
    };
    return {
      read: async (chatbotId, userId) => {
        const { chatbot } = await access.assert(
          chatbotId,
          ChatbotMemberRole.VIEWER,
          userId,
        );
        const view = await pages.view(chatbot);
        const row = await pages.findForChatbot(chatbotId);
        const people = row
          ? (await pageAccess.list(row.id)).map((e) => ({
              id: e.id,
              kind: e.kind,
              value: e.value,
            }))
          : [];
        const words = view.settings.branding;
        const brand = view.settings.brand;
        return {
          title: words.title,
          assistantName: words.assistantName,
          welcome: words.welcome ?? '',
          colour: brand?.accent ?? words.accentColour ?? null,
          bubble: brand?.bubbleColour ?? 'brand',
          theme: brand?.theme ?? 'light',
          startCards: brand?.startCards ?? null,
          startCardOptions: view.startCardOptions,
          people,
        };
      },
      setWords: async (chatbotId, userId, patch) => {
        const chatbot = await edit(chatbotId, userId);
        const view = await pages.view(chatbot);
        // The page as it is, with only these words changed (never its status or access).
        await pages.save(chatbot, {
          status: view.status,
          access: view.access,
          settings: {
            ...view.settings,
            branding: { ...view.settings.branding, ...patch },
          },
        } as unknown as UpdateBotPageDto);
      },
      setLook: async (chatbotId, userId, patch) => {
        const chatbot = await edit(chatbotId, userId);
        await pages.saveBrand(chatbot, patch as UpdateBotPageBrandDto);
      },
      addPeople: async (chatbotId, userId, emails) => {
        await edit(chatbotId, userId);
        const row = await pageRow(chatbotId);
        await pageAccess.add(
          row.id,
          emails.map((value) => ({ kind: BotPageAccessKind.EMAIL, value })),
        );
      },
      removePerson: async (chatbotId, userId, entryId) => {
        await edit(chatbotId, userId);
        const row = await pageRow(chatbotId);
        await pageAccess.remove(row.id, entryId);
      },
    };
  }

  /** The Reorganise panel's own service, with its route's gates (an editor, the bot switch). */
  /** The Safety screen's services, each with its own role check, plus the screen's switch. */
  safety(): CopilotSafetyDeps | null {
    const { access, homeService, safetyRules, crisisSuite } = this;
    if (
      !access ||
      !homeService ||
      !safetyRules ||
      !crisisSuite ||
      !this.toggles ||
      !this.permissions
    )
      return null;
    const gate = async (
      chatbotId: string,
      userId: number,
      role: ChatbotMemberRole,
    ) => {
      await access.assert(chatbotId, role, userId);
      await this.assertReplies(
        userId,
        role === ChatbotMemberRole.VIEWER
          ? PERMISSIONS.VIEW_WHATSAPP_BOT
          : PERMISSIONS.EDIT_WHATSAPP_BOT,
      );
    };
    const packs = () =>
      Object.values(SAFETY_PACKS).map((p) => ({
        id: p.id as string,
        name: p.name,
        strength: p.strength,
      }));
    return {
      packs,
      pack: async (chatbotId, userId) => {
        await gate(chatbotId, userId, ChatbotMemberRole.VIEWER);
        const view = await safetyRules.view(chatbotId);
        const p = packs().find((x) => x.id === view.pack?.id);
        return {
          id: p?.id ?? null,
          name: p?.name ?? null,
          strength: p?.strength ?? null,
        };
      },
      setPack: async (chatbotId, userId, pack) => {
        // The pack is an owner's (the route's own role); the tool only ever proposes a stricter one.
        await gate(chatbotId, userId, ChatbotMemberRole.OWNER);
        await homeService.changePack(chatbotId, { pack });
      },
      rules: async (chatbotId, userId) => {
        await gate(chatbotId, userId, ChatbotMemberRole.VIEWER);
        return safetyRules.view(chatbotId);
      },
      changeRule: async (chatbotId, userId, change, version) => {
        await gate(chatbotId, userId, ChatbotMemberRole.EDITOR);
        // SV3-4 (E-29): the card's rule is judged as it is confirmed.
        await safetyRules.change(chatbotId, change as never, version, {
          judge: true,
        });
      },
      tryRule: async (chatbotId, userId, rule, message) => {
        await gate(chatbotId, userId, ChatbotMemberRole.EDITOR);
        return safetyRules.tryRule(chatbotId, rule, message);
      },
      crisisCheck: async (chatbotId, userId, languages) => {
        await gate(chatbotId, userId, ChatbotMemberRole.EDITOR);
        // As the Safety screen runs it: a failing language is turned off for people.
        return crisisSuite.run(chatbotId, languages);
      },
    };
  }

  regroup(): CopilotBookDeps | null {
    const { access, regroupService: regroup } = this;
    if (!access || !regroup || !this.toggles || !this.permissions) return null;
    const gate = async (chatbotId: string, userId: number, edit: boolean) => {
      await access.assert(
        chatbotId,
        edit ? ChatbotMemberRole.EDITOR : ChatbotMemberRole.VIEWER,
        userId,
      );
      await this.assertReplies(
        userId,
        edit ? PERMISSIONS.EDIT_WHATSAPP_BOT : PERMISSIONS.VIEW_WHATSAPP_BOT,
      );
    };
    return {
      status: async (chatbotId, userId) => {
        await gate(chatbotId, userId, false);
        const now = await regroup.statusOfBook(chatbotId);
        return { state: now?.state ?? null, canUndo: !!now?.canUndo };
      },
      estimate: async (chatbotId, userId) => {
        await gate(chatbotId, userId, true);
        const e = await regroup.estimate(chatbotId);
        return {
          available: e.available,
          reason: e.reason,
          canSpend: e.canSpend,
          busy: (e.busy as unknown[]).map((b) =>
            typeof b === 'string'
              ? b
              : String((b as { title?: string })?.title ?? b),
          ),
          costUsd: e.estimate.costUsd,
          minutes: e.estimate.minutes,
          sources: e.estimate.sources,
        };
      },
      act: async (chatbotId, userId, op) => {
        await gate(chatbotId, userId, true);
        if (op === 'start') await regroup.start(chatbotId, userId);
        else if (op === 'retry') await regroup.retry(chatbotId);
        else if (op === 'apply') await regroup.apply(chatbotId, userId);
        else if (op === 'discard') await regroup.discard(chatbotId, userId);
        else await regroup.undo(chatbotId, userId);
      },
    };
  }

  /** Your answers: the template's setup questions; a written answer goes through setup's path. */
  setupAnswers(): CopilotSetupAnswersDeps | null {
    const {
      access,
      checklistService,
      templateRegistry,
      templateService,
      careDb,
    } = this;
    if (
      !access ||
      !checklistService ||
      !templateRegistry ||
      !templateService ||
      !careDb ||
      !this.toggles ||
      !this.permissions
    )
      return null;
    return {
      answers: async (chatbotId, userId) => {
        await access.assert(chatbotId, ChatbotMemberRole.VIEWER, userId);
        await this.assertReplies(userId, PERMISSIONS.VIEW_WHATSAPP_BOT);
        const [install] = (await careDb.query(
          `SELECT template_id FROM chatbot_template_installs
            WHERE chatbot_id = $1 ORDER BY installed_at ASC LIMIT 1`,
          [chatbotId],
        )) as { template_id: string }[];
        if (!install) return [];
        const found = await templateRegistry.byId(install.template_id);
        const fills = new Map(
          (found?.template.setup ?? []).map((q) => [
            q.key,
            q.fills.map((f) => f.to as string),
          ]),
        );
        const { answers } = await checklistService.answers(chatbotId);
        return answers.map<CopilotSetupAnswer>((a) => ({
          key: a.key,
          ask: a.ask,
          kind: a.kind,
          answer: a.answer,
          safety:
            (fills.get(a.key) ?? []).some((to) => SAFETY_FILLS.includes(to)) ||
            a.became.some((b) => b.kind === 'helpline' || b.kind === 'pack'),
        }));
      },
      answer: async (chatbotId, userId, key, text) => {
        await access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
        await this.assertReplies(userId, PERMISSIONS.EDIT_WHATSAPP_BOT);
        try {
          const { staged } = await templateService.answerLater(
            chatbotId,
            key,
            text,
          );
          return { staged };
        } catch (error) {
          // SV3-24: a phone question is applied as setup applies it (set_answer lets through only
          // a non-safety phone question); answerLater takes written answers only.
          const code = (
            error as { getResponse?: () => { errorCode?: string } }
          )?.getResponse?.()?.errorCode;
          if (code !== 'answer_in_settings') throw error;
          const { staged } = await templateService.applySetupAnswer(
            chatbotId,
            key,
            text,
            { userId, personWords: text },
          );
          return { staged };
        }
      },
    };
  }

  /** Questions it can't answer yet: the screen's own list and buttons, with its gates. */
  gaps(): CopilotGapsDeps | null {
    const { access, gapsService: gaps, exactAnswersService: exact } = this;
    if (!access || !gaps || !exact || !this.toggles || !this.permissions)
      return null;
    const edit = async (chatbotId: string, userId: number) => {
      await access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
      await this.assertReplies(userId, PERMISSIONS.EDIT_WHATSAPP_BOT);
    };
    return {
      list: async (chatbotId, userId) => {
        await access.assert(chatbotId, ChatbotMemberRole.VIEWER, userId);
        await this.assertReplies(userId, PERMISSIONS.SYSTEM_ACCESS);
        const { gaps: all } = await gaps.list(chatbotId);
        return all.map(({ id, kind, question, count }) => ({
          id,
          kind,
          question,
          count,
        }));
      },
      crisis: async (chatbotId, userId, question) => {
        const { chatbot } = await access.assert(
          chatbotId,
          ChatbotMemberRole.VIEWER,
          userId,
        );
        return !!(await exact.crisisQuestion(chatbot, [question]));
      },
      answer: async (chatbotId, userId, gapId, text) => {
        await edit(chatbotId, userId);
        await gaps.answer(chatbotId, gapId, text);
      },
      decline: async (chatbotId, userId, gapId) => {
        await edit(chatbotId, userId);
        await gaps.decline(chatbotId, gapId);
      },
      dismiss: async (chatbotId, userId, gapId, undo) => {
        await edit(chatbotId, userId);
        await gaps.dismiss(chatbotId, gapId, undo);
      },
    };
  }
}
