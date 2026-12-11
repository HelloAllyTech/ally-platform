import { useGetAssistantConfigQuery, useGetAssistantRulesQuery } from "@api";

import { formGroups } from "./formGroups";
import { WORKSPACE_SECTIONS } from "./sections";

/**
 * The sections with nothing to show in this good bot, left out of the navigator. A section's own
 * content beside its fields counts: the knowledge slot, the Author's cost lock, Before you go live,
 * the owner's rules (TE1). A section showing only named fields has none. Shared by the workspace
 * and the page's menu, which read the same cached settings.
 */
export const useHiddenSections = (
  chatbotId: string,
  { canEdit, goLiveShown }: { canEdit: boolean; goLiveShown: boolean },
): string[] => {
  const snapshot = useGetAssistantConfigQuery(chatbotId).data;
  // TE1: the owner's rules sit in Conversations (absent, 404, while Ally's switch is off).
  const rulesShown = Boolean(useGetAssistantRulesQuery(chatbotId).data);
  if (!snapshot) return [];
  return WORKSPACE_SECTIONS.filter(
    s =>
      !formGroups(
        snapshot,
        s,
        s.fields
          ? {}
          : {
              knowledge: true,
              running: snapshot.isAuthor && canEdit,
              safety_privacy: goLiveShown && !snapshot.live,
              conversations: rulesShown,
            },
      ).length,
  ).map(s => s.id);
};
