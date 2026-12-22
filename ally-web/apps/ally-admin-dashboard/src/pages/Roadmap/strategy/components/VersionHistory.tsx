import React, { useEffect, useState } from "react";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import { useGetStrategyAgentVersionQuery } from "@api";
import { DiffBlock } from "@components/builder/DiffBlock";
import { Select } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import type { StrategyVersionSummary } from "@types";

import { copy } from "../copy";
import { shortDate } from "../format";

const h = copy.history;

const VersionDiff: React.FC<{ from: number; to: number }> = ({ from, to }) => {
  const older = Math.min(from, to);
  const newer = Math.max(from, to);
  const a = useGetStrategyAgentVersionQuery(older);
  const b = useGetStrategyAgentVersionQuery(newer);
  if (a.isLoading || b.isLoading) {
    return (
      <div aria-busy="true" aria-label={h.loading}>
        <SkeletonText paragraph lineCount={4} />
      </div>
    );
  }
  if (a.isError || b.isError || !a.data || !b.data) {
    return (
      <p role="alert" className="m-0 text-sm text-typography-900">
        {h.failed}
      </p>
    );
  }
  return (
    <div className="overflow-hidden rounded border border-neutral-200">
      <DiffBlock oldText={a.data.markdown ?? ""} newText={b.data.markdown ?? ""} />
    </div>
  );
};

/**
 * Every version of the strategy, newest first, with what changed in each and why; and a line diff
 * of the rendered document between any two versions (Builder's `DiffBlock`).
 */
export const VersionHistory: React.FC<{
  versions: StrategyVersionSummary[];
  sectionTitles: Map<string, string>;
}> = ({ versions, sectionTitles }) => {
  const newest = versions[0]?.version;
  const previous = versions[1]?.version;
  const [from, setFrom] = useState<number | undefined>(previous);
  const [to, setTo] = useState<number | undefined>(newest);

  // A new version arriving moves "To" along with it when it was on the newest.
  useEffect(() => {
    setTo(current => (current === undefined || current === previous ? newest : current));
    setFrom(current => current ?? previous);
  }, [newest, previous]);

  return (
    <details className="group rounded-md border border-border-light bg-white">
      <summary className="cursor-pointer select-none px-4 py-3 text-base font-semibold text-typography-900">
        {h.heading}
      </summary>
      <div className="flex flex-col gap-4 border-t border-border-light p-4">
        {versions.length < 2 ? (
          <p className="m-0 text-sm text-typography-600">{h.only}</p>
        ) : (
          <div className="flex flex-col gap-3">
            <h4 className="m-0 text-sm font-semibold text-typography-900">{h.compare}</h4>
            <div className="flex flex-wrap gap-3">
              {(
                [
                  ["from", h.from, from, setFrom],
                  ["to", h.to, to, setTo],
                ] as const
              ).map(([key, label, value, set]) => (
                <Select
                  key={key}
                  id={`strategy-diff-${key}`}
                  labelText={label}
                  size="sm"
                  value={value === undefined ? "" : String(value)}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    set(Number(e.target.value))
                  }
                >
                  {versions.map(v => (
                    <SelectItem
                      key={v.version}
                      value={String(v.version)}
                      text={h.versionOption(v.version, shortDate(v.createdAt))}
                    />
                  ))}
                </Select>
              ))}
            </div>
            {from !== undefined && to !== undefined && from !== to ? (
              <VersionDiff from={from} to={to} />
            ) : (
              <p className="m-0 text-sm text-typography-600">{h.same}</p>
            )}
          </div>
        )}

        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {versions.map(v => (
            <li key={v.version} className="flex flex-col gap-1 text-sm">
              <p className="m-0 font-medium text-typography-900">
                {copy.document.version(v.version, shortDate(v.createdAt))} · {h.score(v.score)}
              </p>
              {v.changeSummary?.length ? (
                <ul className="m-0 list-disc pl-5 text-typography-800">
                  {v.changeSummary.map((note, i) => (
                    <li key={`${v.version}-${i}`}>
                      <span className="font-medium">
                        {sectionTitles.get(note.sectionKey) ?? note.sectionKey}:
                      </span>{" "}
                      {note.summary}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-typography-600">{h.noChanges}</p>
              )}
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
};
