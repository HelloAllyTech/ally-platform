import React from "react";

import { CheckupSection } from "./Checkup";
import { PersonalitySection } from "./Personality";
import { YourAnswers } from "./YourAnswers";
import { ChatbotBuild } from "../../Onboarding/create/ChatbotBuild";
import { Parts } from "../ui/Parts";

import type { SectionProps } from "./props";
import type { BuildPart } from "../sections";

/**
 * Edit, in three parts. How it answers: what was said at setup (UX2 §3). Fine-tune: for an editor,
 * the same Create and Build screen as a new chatbot, on this chatbot's working copy (Copilot or the
 * form beside the test chatbot, Apply once it is live). Test it: the crisis check and ten likely
 * questions first, the saved tests under "Advanced". Viewers, and an archived chatbot, get the
 * read-only Personality under How it answers, and Check-up; no Fine-tune.
 */
export const BuildSection: React.FC<
  SectionProps & { part: BuildPart; onPart: (part: BuildPart) => void }
> = ({ part: asked, onPart, ...props }) => {
  const parts: BuildPart[] = props.canEdit
    ? ["personality", "tune", "checkup"]
    : ["personality", "checkup"];
  const part = parts.includes(asked) ? asked : "personality";
  return (
    <>
      <Parts parts={parts} value={part} onChange={onPart} testId="build-parts" />
      <div id={`part-panel-${part}`} role="tabpanel" aria-labelledby={`part-tab-${part}`}>
        {part === "personality" && (
          <>
            <YourAnswers botId={props.bot.id} canEdit={props.canEdit} go={props.go} />
            {!props.canEdit && <PersonalitySection {...props} />}
          </>
        )}
        {part === "tune" && (
          <ChatbotBuild
            chatbotId={props.bot.id}
            canEdit={props.canEdit}
            archived={Boolean(props.bot.archivedAt)}
            part="screen"
          />
        )}
        {part === "checkup" &&
          (props.canEdit ? (
            <ChatbotBuild
              chatbotId={props.bot.id}
              canEdit={props.canEdit}
              archived={Boolean(props.bot.archivedAt)}
              part="checkup"
              advanced={<CheckupSection {...props} />}
            />
          ) : (
            <CheckupSection {...props} />
          ))}
      </div>
    </>
  );
};
