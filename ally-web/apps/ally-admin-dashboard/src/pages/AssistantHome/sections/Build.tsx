import React from "react";

import { PersonalitySection } from "./Personality";
import { ChatbotBuild } from "../../Onboarding/create/ChatbotBuild";

import type { SectionProps } from "./props";

/**
 * Edit is editing the bot and nothing else. For an editor it is the same Create and Build screen
 * as a new chatbot, on this chatbot's working copy: Copilot beside the test chatbot, or the form,
 * and Apply once it is live. Viewers, and an archived chatbot, get the read-only personality.
 * What was said at setup lives in What it knows and Settings, and testing is the Test it tab.
 */
export const BuildSection: React.FC<SectionProps> = props =>
  props.canEdit ? (
    <ChatbotBuild
      chatbotId={props.bot.id}
      canEdit={props.canEdit}
      archived={Boolean(props.bot.archivedAt)}
      part="screen"
    />
  ) : (
    <PersonalitySection {...props} />
  );
