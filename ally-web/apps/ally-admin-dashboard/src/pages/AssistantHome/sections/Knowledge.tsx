import React from "react";

import { KnowledgeTools } from "./KnowledgeTools";
import { KnowsSection } from "./Knows";
import { YourAnswers } from "./YourAnswers";
import { MediaLibrary } from "../media/MediaLibrary";
import { Parts } from "../ui/Parts";
import { ListsSection } from "../userLists/ListsSection";

import type { SectionProps } from "./props";
import type { KnowledgePart } from "../sections";

/**
 * Knowledge (stage 2): What it knows and Lists as two parts; MM1 adds What it can send. The assistant's own tools no longer
 * sit among the lists: memory and hand over are in Settings, pages are in Channels.
 */
export const KnowledgeSection: React.FC<
  SectionProps & {
    part: KnowledgePart;
    onPart: (part: KnowledgePart) => void;
    /** A list to open first (`?tool=<key>`). */
    openKey?: string | null;
  }
> = ({ part, onPart, openKey, ...props }) => (
  <>
    <Parts
      parts={["knows", "lists", "media"]}
      value={part}
      onChange={onPart}
      testId="knowledge-parts"
    />
    <div id={`part-panel-${part}`} role="tabpanel" aria-labelledby={`part-tab-${part}`}>
      {part === "media" ? (
        <MediaLibrary botId={props.bot.id} canEdit={props.canEdit} />
      ) : part === "lists" ? (
        <ListsSection {...props} withTools={false} openKey={openKey} />
      ) : (
        <>
          <KnowsSection {...props} />
          {/* What was said at setup that became what it knows; the rest is in Settings. */}
          <YourAnswers
            botId={props.bot.id}
            canEdit={props.canEdit}
            where="knowledge"
            go={props.go}
          />
          <KnowledgeTools bot={props.bot} canEdit={props.canEdit} canManage={props.canManage} />
        </>
      )}
    </div>
  </>
);
