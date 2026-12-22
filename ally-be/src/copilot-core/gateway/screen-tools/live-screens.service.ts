import { Injectable, Optional } from '@nestjs/common';
import { ChatbotMemberRole } from 'src/chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ListDefinitionsService } from 'src/chatbot/lists/list-definitions.service';
import { ListOwnerService } from 'src/chatbot/lists/list-owner.service';
import type { CopilotListsDeps } from '../copilot-deps';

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
  ) {}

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
}
