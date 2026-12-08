import React, { useMemo } from "react";

import { useSearchParams } from "react-router-dom";

import { useGetHubRoadmapQuery } from "@api/productHubRoadmap";

import { ComingSoonTag } from "../ComingSoon";
import { roadmapCopy as c } from "../copy";
import { HubRoadmapPage } from "../HubPages";
import { useHubSignedIn } from "../useHubSignedIn";
import { OpportunityView } from "./OpportunityPage";
import { linkButton } from "./OpportunityParts";
import { RM, filterRoadmap, readRoadmapFilters, roadmapViewCounts } from "./viewModel";

const select =
  "h-8 cursor-pointer border border-solid border-[#c6c6c6] bg-white px-2.5 text-[13px] text-typography-900";
const viewButton = "h-[30px] cursor-pointer border-0 px-3 text-[13px]";
const divider = "border-0 border-l border-solid border-[#c6c6c6]";

/**
 * The Hub's Roadmap (chunk 08, canvas "Roadmap · Opportunity preview"): the Opportunities list is
 * the left panel; here, a toolbar that filters it (Show, Mine, Area, Type, Leader, newest first)
 * and the open Opportunity in full, the first in the list until you pick one [FP-3498: it reads
 * like the case for it]. With none yet, the empty page that was here before, unchanged.
 */
export const RoadmapPage: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetHubRoadmapQuery();
  const [params, setParams] = useSearchParams();
  const { userId } = useHubSignedIn();
  const f = readRoadmapFilters(params);
  const items = useMemo(() => data?.items ?? [], [data]);

  const options = useMemo(() => {
    const uniq = (xs: (string | null)[]) =>
      [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b));
    return {
      types: uniq(items.map(i => i.type)),
      areas: uniq(items.map(i => i.area)),
      leaders: [
        ...new Map(items.filter(i => i.leader).map(i => [i.leader!.userId, i.leader!])).values(),
      ].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")),
    };
  }, [items]);

  if (isLoading) return <p className="m-0 p-6 text-sm text-typography-700">{c.loading}</p>;
  if (isError) {
    return (
      <div className="flex items-center gap-3 p-6 text-sm" role="alert">
        <span>{c.failed}</span>
        <button type="button" className={linkButton} onClick={() => refetch()}>
          {c.retry}
        </button>
      </div>
    );
  }
  if (!data || items.length === 0) return <HubRoadmapPage />;

  const shown = filterRoadmap(items, f, userId);
  const open = params.get(RM.open) ?? shown[0]?.code ?? null;
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    // A new filter shows the first Opportunity it keeps.
    if (key !== RM.open) next.delete(RM.open);
    setParams(next, { replace: true });
  };
  const t = c.toolbar;

  return (
    <div className="flex min-h-full flex-col" data-testid="product-hub-roadmap-feed">
      <div
        role="toolbar"
        aria-label={t.filters}
        className="flex shrink-0 flex-wrap items-center gap-2 border-0 border-b border-solid border-border-light bg-white px-6 py-3"
      >
        <div role="group" aria-label={t.show} className="flex border border-solid border-[#c6c6c6]">
          {roadmapViewCounts(items, f, userId).map((v, i) =>
            v.soon ? (
              // Building, Measuring and Shipped arrive with chunk 12: in place, disabled, no count.
              <button
                key={v.view}
                type="button"
                disabled
                aria-disabled
                title={c.toolbar.soon}
                className={`${viewButton} ${divider} flex cursor-not-allowed items-center gap-1.5 bg-white text-[#8d8d8d]`}
              >
                {v.label} <ComingSoonTag />
              </button>
            ) : (
              <button
                key={v.view}
                type="button"
                aria-pressed={f.view === v.view}
                onClick={() => set(RM.view, v.view === "active" ? "" : v.view)}
                className={`${viewButton} ${i > 0 ? divider : ""} ${
                  f.view === v.view
                    ? "bg-typography-900 text-white"
                    : "bg-white text-typography-900"
                }`}
              >
                {v.label}
                {v.n !== null && (
                  <>
                    {" "}
                    <span
                      className={
                        v.urgent && v.n > 0 && f.view !== v.view ? "text-[#da1e28]" : undefined
                      }
                    >
                      {v.n}
                    </span>
                  </>
                )}
              </button>
            ),
          )}
        </div>
        <select
          aria-label={t.mine}
          className={select}
          value={f.mine ? "1" : ""}
          onChange={e => set(RM.mine, e.target.value)}
        >
          <option value="">{t.anyone}</option>
          <option value="1">{t.ledByMe}</option>
        </select>
        <select
          aria-label={t.area}
          className={select}
          value={f.area}
          onChange={e => set(RM.area, e.target.value)}
        >
          <option value="">{t.anyArea}</option>
          {options.areas.map(a => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select
          aria-label={c.columns.type}
          className={select}
          value={f.type}
          onChange={e => set(RM.type, e.target.value)}
        >
          <option value="">{c.filters.anyType}</option>
          {options.types.map(ty => (
            <option key={ty} value={ty}>
              {ty}
            </option>
          ))}
        </select>
        <select
          aria-label={c.columns.leader}
          className={select}
          value={f.leader}
          onChange={e => set(RM.leader, e.target.value)}
        >
          <option value="">{c.filters.anyLeader}</option>
          <option value="none">{c.filters.noLeader}</option>
          {options.leaders.map(l => (
            <option key={l.userId} value={String(l.userId)}>
              {l.name ?? "Someone"}
            </option>
          ))}
        </select>
        <span className="flex-1" />
        {/* Newest first is the only order today; the board's sort menu waits for more. */}
        <span
          aria-disabled
          title={c.toolbar.soon}
          className="flex h-8 items-center gap-1.5 whitespace-nowrap border border-solid border-[#c6c6c6] bg-white px-2.5 text-[13px] text-typography-900"
        >
          {c.filters.newest} ▾ <ComingSoonTag />
        </span>
      </div>
      {open ? (
        <OpportunityView key={open} code={open} whyWeBelieve />
      ) : (
        <p className="m-0 px-6 py-5 text-sm text-typography-700">{c.noMatch}</p>
      )}
    </div>
  );
};
