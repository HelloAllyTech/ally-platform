import React, { useEffect, useState } from "react";

import { Tabs } from "@ally-ui-mono/design-system";
import { AssistantCopilotPanel } from "@components/assistant-copilot";
import type { AssistantCopilotRequest } from "@types";

import { ChangeCentre } from "./ChangeCentre";
import { WS } from "./copy";

import "./workspace.css";

/**
 * The assistant home's right-hand panel when the copilot is on (book plan P6): the saved copilot
 * (story C2, "on every screen") and the one History with "Waiting to go live", replacing the old
 * "Change your assistant" panel. The caller shows it only when the server reports the copilot on.
 */
export const HomeCopilotPanel: React.FC<{
  chatbotId: string;
  canEdit: boolean;
  live: boolean;
  /** Which home section the person is on, sent with each message (C2). */
  screen: string;
  onTryIt?: (question: string) => void;
  onChanged: () => void;
  header?: React.ReactNode;
  /** A message another section hands to the copilot (the knowledge book's passage actions). */
  request?: AssistantCopilotRequest | null;
}> = ({ chatbotId, canEdit, live, screen, onTryIt, onChanged, header, request }) => {
  const [tab, setTab] = useState<"copilot" | "history">("copilot");
  // A handed-over request brings the copilot tab forward.
  useEffect(() => {
    if (request) setTab("copilot");
  }, [request]);
  return (
    <div
      className="ally-v2 ally-gb ally-ws__home"
      data-look="good-bots"
      data-testid="home-copilot-panel"
    >
      {header}
      {/* The two panes stay below (the copilot's chat must stay mounted), so the tabs hold none. */}
      <Tabs
        variant="segmented"
        label={WS.home.tabs}
        value={tab}
        onValueChange={value => setTab(value as "copilot" | "history")}
        items={[
          { value: "copilot", label: WS.panes.copilot, content: null },
          { value: "history", label: WS.history.title, content: null },
        ]}
      />
      <div hidden={tab !== "copilot"} className="ally-ws__home-pane">
        <AssistantCopilotPanel
          chatbotId={chatbotId}
          context={{ screen }}
          request={request}
          onTryIt={onTryIt}
          onConfigChanged={onChanged}
        />
      </div>
      {tab === "history" && (
        <ChangeCentre chatbotId={chatbotId} canEdit={canEdit} live={live} onChanged={onChanged} />
      )}
    </div>
  );
};
