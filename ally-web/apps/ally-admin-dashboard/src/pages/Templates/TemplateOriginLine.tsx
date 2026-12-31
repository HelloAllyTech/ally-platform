import React from "react";

import { Button } from "@ally-ui-mono/design-system";
import { useGetTemplateOriginQuery } from "@api";

import { TEMPLATE_COPY as C, fillIn } from "./copy";

/**
 * Overview and How it works (T1): "Set up from: {template}", and while a template's examples are
 * still in a list, how many and a way to replace them. Nothing when it came from no template.
 */
export const TemplateOriginLine: React.FC<{
  botId: string;
  /** Opens the list holding the examples (Tools). Without it, no link. */
  onReplace?: (listKey: string) => void;
  showExamples?: boolean;
}> = ({ botId, onReplace, showExamples = true }) => {
  const { data } = useGetTemplateOriginQuery(botId);
  // Read defensively: an older server, or a mock, may answer with something else.
  const template = data?.template ?? null;
  const lists = Array.isArray(data?.examples_left?.lists) ? data!.examples_left.lists : [];
  if (!template && !lists.length) return null;
  return (
    <div className="ds-type-caption text-ds-muted" data-testid="template-origin">
      {template && <p style={{ margin: 0 }}>{fillIn(C.origin, { template: template.name })}</p>}
      {showExamples &&
        lists.map(list => (
          <p key={list.key} style={{ margin: "4px 0 0" }}>
            {fillIn(C.examplesLeft, { n: list.count, list: list.name })}{" "}
            {onReplace && (
              <Button
                variant="link"
                size="sm"
                onClick={() => onReplace(list.key)}
                data-testid={`replace-examples-${list.key}`}
              >
                {C.replaceExamples}
              </Button>
            )}
          </p>
        ))}
    </div>
  );
};
