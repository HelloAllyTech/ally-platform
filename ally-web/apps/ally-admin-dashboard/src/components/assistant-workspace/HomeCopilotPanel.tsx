import React, { useEffect, useState } from "react";

import { AssistantCopilotPanel } from "@components/assistant-copilot";
import { Segmented } from "@components/v2";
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
    <div className="ally-v2 ally-gb ally-ws__home" data-testid="home-copilot-panel">
      {header}
      <Segmented<"copilot" | "history">
        label={WS.home.tabs}
        value={tab}
        onChange={setTab}
        options={[
          { id: "copilot", label: WS.panes.copilot },
          { id: "history", label: WS.history.title },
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
