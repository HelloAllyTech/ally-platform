import React, { useState } from "react";

import { AssistantCopilotPanel } from "@components/assistant-copilot";
import { Segmented } from "@components/v2";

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
}> = ({ chatbotId, canEdit, live, screen, onTryIt, onChanged, header }) => {
  const [tab, setTab] = useState<"copilot" | "history">("copilot");
  return (
    <div className="ally-v2 ally-ws__home" data-testid="home-copilot-panel">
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
