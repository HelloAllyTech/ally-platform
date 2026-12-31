import React from "react";

import { useGetChatbotDocumentsQuery } from "@api";

import { WS } from "./copy";
import { Help } from "./RegistryField";

export interface Essential {
  id: string;
  label: string;
  done: boolean;
}

/**
 * The "Working" indicator in the workspace header (stories K1, K3): while a document is being
 * read, its plain step name; nothing when nothing is running. The chaptering steps arrive with
 * the knowledge book (P2, P3), which can swap the step names here.
 */
export const WorkingIndicator: React.FC<{ chatbotId: string }> = ({ chatbotId }) => {
  const docs = useGetChatbotDocumentsQuery(chatbotId, { pollingInterval: 15_000 });
  const running = (docs.data ?? []).filter(
    d => !d.archived && d.status !== "indexed" && d.status !== "failed" && d.status !== "ready",
  );
  return (
    <p
      className="ds-type-body-compact text-ds-muted ally-ws__working"
      role="status"
      aria-live="polite"
    >
      {running.length > 0 && (
        <>
          <span className="ally-ws__working-dot" aria-hidden="true" />
          <span className="sr-only">{WS.working.label}: </span>
          {WS.working.reading(running[0].title)}
          {running.length > 1 ? WS.working.more(running.length - 1) : ""}
          <Help text={WS.working.leave} />
        </>
      )}
    </p>
  );
};
