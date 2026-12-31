import React from "react";

import { toast } from "sonner";

import { Button } from "@ally-ui-mono/design-system";
import { useGetRemovedStrategyStatementsQuery, useRestoreStrategyStatementMutation } from "@api";
import { getErrorMessage } from "@utils";

import { copy } from "../copy";
import { shortDate } from "../format";

const r = copy.removed;

/**
 * What was taken out of the strategy, the latest first, by its owner or by the agent. Everyone who
 * reads the strategy sees it; only the owner puts one back. Nothing shows when nothing was removed.
 */
export const RemovedStatements: React.FC<{
  isOwner: boolean;
  sectionTitles: Map<string, string>;
}> = ({ isOwner, sectionTitles }) => {
  const { data } = useGetRemovedStrategyStatementsQuery();
  const [restore, { isLoading }] = useRestoreStrategyStatementMutation();
  if (!data?.length) return null;

  const putBack = async (id: string) => {
    try {
      await restore({ elementId: id }).unwrap();
      toast.success(r.restored);
    } catch (e) {
      toast.error(getErrorMessage(e, copy.document.saveFailed));
    }
  };

  return (
    <details className="group rounded-md border border-border-light bg-white">
      <summary className="cursor-pointer select-none px-4 py-3 text-base font-semibold text-typography-900">
        {r.heading(data.length)}
      </summary>
      <ul className="m-0 flex list-none flex-col gap-2 border-t border-border-light p-4">
        {data.map(x => (
          <li
            key={x.id}
            className="flex flex-col gap-2 rounded border border-neutral-200 bg-white p-3"
          >
            <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-typography-900">
              {x.statement}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-typography-700">
              <span>
                {r.from(sectionTitles.get(x.sectionKey) ?? x.sectionKey, shortDate(x.removedAt))}
              </span>
              {isOwner && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isLoading}
                  aria-label={`${r.restore}: ${x.statement.slice(0, 60)}`}
                  onClick={() => void putBack(x.id)}
                >
                  {r.restore}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
};
