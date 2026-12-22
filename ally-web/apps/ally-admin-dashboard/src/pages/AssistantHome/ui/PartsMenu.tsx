import React, { useState } from "react";

import {
  useGetAssistantChecklistQuery,
  useGetCopilotModelPartsQuery,
  useGetPlatformSwitchesQuery,
  useGetShelfQuery,
} from "@api";
// The parts files directly, not the workspace's index: the menu needs nothing else of it.
import {
  PART_TARGET,
  leftToDo,
  partRows,
  placeMark,
  rowOfScreen,
} from "@components/assistant-workspace/parts/partList";
import type { BotWidePlace, PartRowId } from "@components/assistant-workspace/parts/partList";
import { PartList } from "@components/assistant-workspace/parts/PartListView";

import { ShelfPanel } from "./ShelfPanel";

import type { PartId, SectionId } from "../sections";

/**
 * PL1: the bot page's setup group as the part list. Drawn only while the parts layout is on
 * (`PL1_PARTS_LAYOUT_ENABLED`, on the Copilot thread as `partsLayout`), so with it off the menu
 * reads nothing new. Rows come from the one part map; marks and the count from the checklist.
 */
export const PartsMenu: React.FC<{
  chatbotId: string;
  /** The open workspace screen, while on Edit; null elsewhere. */
  screen: string | null;
  section: SectionId;
  part: PartId | null;
  phone: boolean;
  onScreen: (id: string) => void;
  onPage: (id: SectionId, part?: PartId) => void;
  /** Preview opens Try it; left out (not an editor), Preview isn't offered. */
  onTry?: () => void;
}> = ({ chatbotId, screen, section, part, phone, onScreen, onPage, onTry }) => {
  const map = useGetCopilotModelPartsQuery(chatbotId).data;
  const checklist = useGetAssistantChecklistQuery(chatbotId).data;
  // MESH5: the shelf slot, for editors (they're offered Preview) while MESH_SHELF_ENABLED is on.
  const shelfOn = Boolean(useGetPlatformSwitchesQuery().data?.shelf) && Boolean(onTry);
  const shelfView = useGetShelfQuery(chatbotId, { skip: !shelfOn }).data;
  const [shelfOpen, setShelfOpen] = useState(false);
  const open = (id: PartRowId | BotWidePlace) => {
    const target = PART_TARGET[id];
    if ("tryIt" in target) onTry?.();
    else if ("page" in target) onPage(target.page, target.part);
    else onScreen(target.screen);
  };
  return (
    <>
      <PartList
        rows={partRows(map?.parts, checklist)}
        places={{
          settings: placeMark(checklist, "settings"),
          preview: placeMark(checklist, "preview"),
        }}
        left={leftToDo(checklist)}
        selected={
          screen
            ? rowOfScreen(screen)
            : section === "knowledge" && part === "lists"
              ? "lists"
              : null
        }
        onSelect={open}
        foldable={phone}
        preview={Boolean(onTry)}
        shelf={
          shelfOn
            ? { onOpen: () => setShelfOpen(true), waiting: shelfView?.waiting.length ?? 0 }
            : undefined
        }
      />
      {shelfOpen && <ShelfPanel chatbotId={chatbotId} onClose={() => setShelfOpen(false)} />}
    </>
  );
};
