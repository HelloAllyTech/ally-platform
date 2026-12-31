import React, { useId, useState } from "react";

import { Button, Spinner } from "@ally-ui-mono/design-system";
import { useLazyGetAssistantCopilotExplainQuery } from "@api";
import { en } from "@constants";

import "./copilot.css";

const S = en.assistantCopilot.why;

export interface WhyLinkProps {
  chatbotId: string;
  /** A change card's registry field. */
  field?: string;
  /** A Heads-up card's lever. */
  lever?: string;
  topic?: string;
}

/**
 * Good Bots phase 3: the Why? link on every card. It opens the reviewed "How bots work" words for
 * that setting, in place, on demand only [LD-0022]: practice first, the theory when asked. The words
 * come from code (no model), so they cost nothing and read the same every time.
 */
export const WhyLink: React.FC<WhyLinkProps> = ({ chatbotId, field, lever, topic }) => {
  const [open, setOpen] = useState(false);
  const [load, { data, isFetching, isError }] = useLazyGetAssistantCopilotExplainQuery();
  const panelId = useId();
  if (!field && !lever && !topic) return null;

  const toggle = () => {
    if (!open && !data) void load({ chatbotId, field, lever, topic }, true);
    setOpen(o => !o);
  };

  return (
    <div className="ally-copilot__why">
      <Button
        variant="ghost"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        data-testid="copilot-why"
      >
        {open ? S.hide : S.show}
      </Button>
      {open && (
        <div id={panelId} className="ally-copilot__why-body">
          {isFetching ? (
            <Spinner label={S.loading} showLabel />
          ) : isError ? (
            <p>{S.failed}</p>
          ) : data?.explain ? (
            <>
              <p className="ally-copilot__strong">{data.explain.title}</p>
              <p>{data.explain.about}</p>
              {data.explain.when && <p className="ally-copilot__muted">{data.explain.when}</p>}
            </>
          ) : (
            <p>{S.none}</p>
          )}
        </div>
      )}
    </div>
  );
};
