import React, { useId } from "react";

import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";

import { type HubOpportunityRow, useGetHubRoadmapQuery } from "@api/productHubRoadmap";

import { hubCopy, roadmapCopy as rc, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { useHubSignedIn } from "../useHubSignedIn";
import { RM, filterRoadmap, readRoadmapFilters, viewLabel } from "./viewModel";

const p = hubCopy.panel;

/** Status chip tones from the canvas (IdeasPane's Opportunities list). */
export const statusTone: Record<string, string> = {
  needs_leader: "bg-[#fff1f1] text-[#a2191f]",
  led: "bg-[#edf5ff] text-[#0043ce]",
  revisiting: "bg-[#fcf4d6] text-[#684e00]",
};

const meta = (o: HubOpportunityRow) =>
  [o.type, o.leader?.name ?? rc.panel.noLeader, rc.panel.pieces(o.pieces.locked, o.pieces.needed)]
    .filter(Boolean)
    .join(" · ");

/**
 * The Roadmap's side of the left panel (canvas: IdeasPane on Roadmap, Opportunity and a document):
 * "Opportunities" with the chosen view and how many, a search, then the list under the toolbar's
 * filters, newest first. The open one is marked; choosing one shows it on the Roadmap.
 */
export const RoadmapViews: React.FC<{ onNavigate?: () => void }> = ({ onNavigate }) => {
  const { data } = useGetHubRoadmapQuery();
  const { userId } = useHubSignedIn();
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const searchId = useId();
  const onList = pathname === hubPath.roadmap();
  // Filters belong to the Roadmap page's address; on an Opportunity or a document the panel shows
  // the default view.
  const listParams = onList ? params : new URLSearchParams();
  const filters = readRoadmapFilters(listParams);
  const items = data?.items ?? [];
  const shown = filterRoadmap(items, filters, userId);
  const openCode = onList
    ? (params.get(RM.open) ?? shown[0]?.code ?? null)
    : decodeURIComponent(pathname.slice(hubPath.roadmap().length + 1).split("/")[0] ?? "");

  const withParams = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(listParams);
    change(next);
    const qs = next.toString();
    return `${hubPath.roadmap()}${qs ? `?${qs}` : ""}`;
  };

  return (
    <div data-testid="hub-panel-roadmap" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-baseline gap-2 px-[18px] pb-1.5 pt-3.5">
        <h2 className="m-0 flex-1 text-xs font-semibold text-typography-700">{rc.panel.title}</h2>
        {data && (
          <span className="text-xs text-typography-700">
            {viewLabel(filters.view)} · {shown.length}
          </span>
        )}
      </div>
      <div className="border-0 border-b border-solid border-border-light px-4 pb-2.5">
        <label htmlFor={searchId} className="sr-only">
          {p.roadmapSearch}
        </label>
        <input
          id={searchId}
          type="search"
          value={filters.q}
          placeholder={p.roadmapSearch}
          onChange={e => {
            const q = e.target.value;
            navigate(
              withParams(n => {
                if (q) n.set(RM.q, q);
                else n.delete(RM.q);
              }),
              { replace: onList },
            );
          }}
          className="h-8 w-full border-0 border-b border-solid border-[#8d8d8d] bg-[#f4f4f4] px-3 text-[13px] text-typography-900 outline-none focus:border-primary-500"
        />
      </div>
      <ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0 py-1">
        {data && shown.length === 0 && (
          <li className="px-[18px] py-3 text-[13px] text-typography-700">
            {items.length ? rc.noMatch : rc.panel.none}
          </li>
        )}
        {shown.map(o => {
          const open = o.code === openCode;
          return (
            <li key={o.code}>
              <Link
                to={withParams(n => n.set(RM.open, o.code))}
                replace={onList}
                onClick={onNavigate}
                aria-current={open ? "true" : undefined}
                className={`block border-0 border-l-[3px] border-solid py-[9px] pl-[13px] pr-4 text-typography-900 no-underline ${
                  open
                    ? "border-primary-500 bg-[#edf5ff]"
                    : "border-transparent bg-white hover:bg-[#f4f4f4]"
                }`}
              >
                <span className="flex items-center gap-1.5 overflow-hidden whitespace-nowrap">
                  <span className="text-xs text-typography-700">{o.code}</span>
                  <span className={`px-1.5 py-px text-xs ${statusTone[o.status] ?? ""}`}>
                    {rc.status[o.status] ?? o.status}
                  </span>
                  <span className="flex-1" />
                  <span className="text-xs text-[#6f6f6f]">{shortDate(o.updatedAt)}</span>
                </span>
                <span className="mt-[3px] block truncate text-sm font-medium">{o.title}</span>
                <span className="mt-0.5 block truncate text-xs text-typography-700">{meta(o)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
