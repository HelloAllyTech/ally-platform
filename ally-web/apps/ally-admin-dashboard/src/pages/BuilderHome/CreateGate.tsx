import React from "react";

import { Link } from "react-router-dom";

import { useGetAssistantCopilotStatusQuery } from "@api";

import { BUILDER_HOME, CREATE_MIN_WIDTH } from "./copy";
import { manageBotsPath } from "./paths";
import { useMedia } from "../AssistantHome/userLists/useMedia";

import "./builderHome.css";

/**
 * Wraps the create screen (stage 2): below 1280px it renders an "open on a laptop" message and
 * mounts nothing, so no blank chatbot is created that cannot be built. A bookmark or a typed
 * address is held back the same as the home's Create button.
 */
export const CreateGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const wide = useMedia(`(min-width: ${CREATE_MIN_WIDTH}px)`);
  // Book plan P6: with the saved copilot on, the floor drops; it stays for the old screen.
  const copilotStatus = useGetAssistantCopilotStatusQuery(undefined, { skip: wide });
  if (wide || copilotStatus.data?.enabled) return <>{children}</>;
  if (copilotStatus.isLoading) return null;
  return (
    <div className="ally-gb ally-list-page" data-look="good-bots" data-testid="create-narrow">
      <div className="bh-card ally-list-page__choice" role="status">
        <div>
          <h1 className="ds-type-body bh-heading">{BUILDER_HOME.narrow.title}</h1>
          <p className="ds-type-body-compact bh-small">{BUILDER_HOME.narrow.body}</p>
        </div>
        <Link to={manageBotsPath()} className="bh-link">
          {BUILDER_HOME.create.openLink}
        </Link>
      </div>
    </div>
  );
};
