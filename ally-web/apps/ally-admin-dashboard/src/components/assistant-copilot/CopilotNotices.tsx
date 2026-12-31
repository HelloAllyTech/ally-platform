import React from "react";

import { Button } from "@ally-ui-mono/design-system";
import type { AssistantCopilotNotice } from "@types";

/**
 * RX1 C6: what the copilot shows instead of doing something: a refusal's fixed line, or the line
 * for a screen it opened, each with its button ("Open Safety"). The words are Ally's fixed text
 * from the server. The button shows only where the screen can open it.
 */
export const CopilotNotices: React.FC<{
  refusals?: AssistantCopilotNotice[];
  openScreens?: AssistantCopilotNotice[];
  onOpenScreen?: (screen: string) => void;
  canOpenScreen?: (screen: string) => boolean;
}> = ({ refusals = [], openScreens = [], onOpenScreen, canOpenScreen = () => true }) => (
  <>
    {[...refusals, ...openScreens].map((notice, index) => (
      <div
        key={`${notice.reason ?? notice.screen ?? "notice"}-${index}`}
        className="ds-type-body-compact ally-copilot__card"
        role="note"
        data-testid="copilot-notice"
      >
        <p className="ally-copilot__text">{notice.line}</p>
        {notice.screen && notice.button && onOpenScreen && canOpenScreen(notice.screen) && (
          <div className="ally-copilot__actions">
            <Button variant="secondary" onClick={() => onOpenScreen(notice.screen!)}>
              {notice.button}
            </Button>
          </div>
        )}
      </div>
    ))}
  </>
);
