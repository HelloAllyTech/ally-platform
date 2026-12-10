import React, { useId, useState } from "react";

import { Button, InlineLoading } from "@ally-ui-mono/ui-shared";
import { useLazyGetAssistantCopilotExplainQuery } from "@api";
import { en } from "@constants";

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
    <div className="mt-1">
      <Button
        kind="ghost"
        size="sm"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        data-testid="copilot-why"
      >
        {open ? S.hide : S.show}
      </Button>
      {open && (
        <div id={panelId} className="mt-1 rounded bg-layer-01 p-2 text-sm">
          {isFetching ? (
            <InlineLoading description={S.loading} />
          ) : isError ? (
            <p>{S.failed}</p>
          ) : data?.explain ? (
            <>
              <p className="font-medium">{data.explain.title}</p>
              <p className="mt-1">{data.explain.about}</p>
              {data.explain.when && <p className="mt-1 text-typography-600">{data.explain.when}</p>}
            </>
          ) : (
            <p>{S.none}</p>
          )}
        </div>
      )}
    </div>
  );
};
