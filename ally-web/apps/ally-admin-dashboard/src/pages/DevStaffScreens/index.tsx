import React from "react";

import { useSearchParams } from "react-router-dom";

import { AssistantHome } from "../AssistantHome";
import { ReadOnlyFrame } from "../ChatbotSupport/ReadOnlyFrame";
import {
  ChannelsPanel,
  KnowledgeLibraryPanel,
  QuickRepliesPanel,
  StartingSettingsPanel,
} from "../WhatsAppBot/AssistantDefaults";

/**
 * Dev only: the staff-only screens (the read-only support frame and the four Defaults panels)
 * without the dashboard's sign-in and sidebar, for the browser tests (`e2e/staffScreens.e2e.ts`),
 * which answer their API calls from fixtures. `/dev/staff-screens?screen=read-only|settings|
 * replies|library|channels`.
 */
const DevStaffScreens: React.FC = () => {
  const [params] = useSearchParams();
  switch (params.get("screen")) {
    case "read-only":
      return (
        <ReadOnlyFrame>
          <AssistantHome readOnly />
        </ReadOnlyFrame>
      );
    case "replies":
      return <QuickRepliesPanel />;
    case "library":
      return <KnowledgeLibraryPanel />;
    case "channels":
      return <ChannelsPanel />;
    default:
      return <StartingSettingsPanel />;
  }
};

export default DevStaffScreens;
