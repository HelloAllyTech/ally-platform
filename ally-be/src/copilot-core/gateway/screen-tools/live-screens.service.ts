import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { BotPageAccessService } from 'src/chatbot/bot-page/bot-page-access.service';
import { BotPageService } from 'src/chatbot/bot-page/bot-page.service';
import type { UpdateBotPageBrandDto } from 'src/chatbot/dto/bot-image.dto';
import type { UpdateBotPageDto } from 'src/chatbot/dto/bot-page.dto';
import { BotPageAccessKind } from 'src/chatbot/enum/bot-page.enum';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ListDefinitionsService } from 'src/chatbot/lists/list-definitions.service';
import { ListOwnerService } from 'src/chatbot/lists/list-owner.service';
import { RulesOwnerService } from 'src/chatbot/sentences/rules-owner.service';
import { SentencesService } from 'src/chatbot/sentences/sentences.service';
import { ruleText } from 'src/chatbot/sentences/words';
import type {
  CopilotListsDeps,
  CopilotPageDeps,
  CopilotRulesDeps,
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
  ) {}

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
