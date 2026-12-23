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
  CopilotListRow,
  CopilotListRowsDeps,
  CopilotQuickReply,
} from '../copilot-deps';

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
    @Optional() private readonly records?: ListRecordsService,
  ) {}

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
    if (!access || !definitions || !owner) return null;
    const edit = (chatbotId: string, userId: number) =>
      access.assert(chatbotId, ChatbotMemberRole.EDITOR, userId);
    return {
      all: async (chatbotId, userId) => {
        const { chatbot } = await access.assert(
          chatbotId,
          ChatbotMemberRole.VIEWER,
          userId,
        );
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
}
