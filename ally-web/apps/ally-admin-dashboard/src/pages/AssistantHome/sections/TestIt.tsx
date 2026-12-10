import React from "react";

import { CheckupSection } from "./Checkup";
import { ChatbotBuild } from "../../Onboarding/create/ChatbotBuild";

import type { SectionProps } from "./props";

/**
 * Test it: the crisis check and ten likely questions first, the saved tests under "Advanced". It
 * was Edit's third part and is a tab of its own now, so testing a good bot is one click from the
 * header, not two. Viewers, and an archived chatbot, get the read-only check-up.
 */
export const TestItSection: React.FC<SectionProps> = props =>
  props.canEdit ? (
    <ChatbotBuild
      chatbotId={props.bot.id}
      canEdit={props.canEdit}
      archived={Boolean(props.bot.archivedAt)}
      part="checkup"
      advanced={<CheckupSection {...props} />}
    />
  ) : (
    <CheckupSection {...props} />
  );
