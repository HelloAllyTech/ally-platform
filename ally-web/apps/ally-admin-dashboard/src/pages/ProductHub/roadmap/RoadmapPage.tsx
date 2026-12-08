import React, { useMemo, useState } from "react";

import { Link, useSearchParams } from "react-router-dom";

import {
  type HubOpportunityRow,
  useGetHubOpportunityQuery,
  useGetHubRoadmapQuery,
} from "@api/productHubRoadmap";
import { FeatureToggleKey, Permissions, ROUTES } from "@constants";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";
import { hasFeature, hasPermissions } from "@utils";

import { roadmapCopy as c, shortDate } from "../copy";
import { HubRoadmapPage } from "../HubPages";
import { hubPath } from "../hubRoutes";
import {
  CaseBlock,
  Decisions,
  DocumentList,
  LeaderChoice,
  PieceSquares,
  StatusChip,
  linkButton,
  metaLine,
} from "./OpportunityParts";

type Segment = "active" | "needsLeader" | "revisiting" | "all";

const inSegment = (row: HubOpportunityRow, s: Segment) =>
  s === "all" ||
  (s === "needsLeader" && row.status === "needs_leader") ||
  (s === "revisiting" && row.status === "revisiting") ||
  // Nothing ships yet (chunk 12), so every Opportunity not being revisited is active.
  (s === "active" && row.status !== "revisiting");

/**
 * The Hub's Roadmap (chunk 08, design board "Roadmap"): every Opportunity, newest first, and a
 * preview beside it that reads like the case for it [FP-3498]. With none yet, the empty page that
 * was here before, unchanged.
 */
export const RoadmapPage: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetHubRoadmapQuery();
  const [params, setParams] = useSearchParams();
  const open = params.get("open");
  const [segment, setSegment] = useState<Segment>("active");
  const [type, setType] = useState("");
  const [leader, setLeader] = useState("");
  const [search, setSearch] = useState("");
  const { permissions, features } = useRoadmapAccess();
  const canOpenOld =
    hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
    hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP);

  const items = useMemo(() => data?.items ?? [], [data]);
  const types = useMemo(
    () => [...new Set(items.map(i => i.type).filter((t): t is string => !!t))].sort(),
    [items],
  );
  const leaders = useMemo(
    () =>
      [
        ...new Map(items.filter(i => i.leader).map(i => [i.leader!.userId, i.leader!])).values(),
      ].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")),
    [items],
  );
  const q = search.trim().toLowerCase();
  const shown = items.filter(
    i =>
      inSegment(i, segment) &&
      (!type || i.type === type) &&
      (!leader || (leader === "none" ? !i.leader : String(i.leader?.userId ?? "") === leader)) &&
      (!q || i.title.toLowerCase().includes(q) || i.code.toLowerCase().includes(q)),
  );

  if (isLoading) {
    return <p className="m-0 p-6 text-sm text-typography-700">{c.loading}</p>;
  }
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

  const counts = data.counts;
  const segments: { key: Segment; label: string; n?: number }[] = [
    { key: "active", label: c.filters.active, n: counts.all - counts.revisiting },
    { key: "needsLeader", label: c.filters.needsLeader, n: counts.needsLeader },
    { key: "revisiting", label: c.filters.revisiting, n: counts.revisiting },
    { key: "all", label: c.filters.all, n: counts.all },
  ];
  const select = "min-h-8 border border-solid border-border-light bg-white px-2 text-sm";

  return (
    <div className="flex h-full min-h-0" data-testid="product-hub-roadmap-feed">
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-6">
        <h1 className="m-0 text-xl font-semibold text-typography-900">{c.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={c.title} className="flex">
            {segments.map(s => (
              <button
                key={s.key}
                type="button"
                aria-pressed={segment === s.key}
                onClick={() => setSegment(s.key)}
                className={`min-h-8 border border-solid border-border-light px-3 text-sm ${
                  segment === s.key
                    ? "bg-typography-900 text-white"
                    : "bg-white text-typography-900"
                }`}
              >
                {s.label}
                {s.n !== undefined && ` ${s.n}`}
              </button>
            ))}
          </div>
          {types.length > 1 && (
            <select
              aria-label={c.columns.type}
              className={select}
              value={type}
              onChange={e => setType(e.target.value)}
            >
              <option value="">{c.filters.anyType}</option>
              {types.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label={c.columns.leader}
            className={select}
            value={leader}
            onChange={e => setLeader(e.target.value)}
          >
            <option value="">{c.filters.anyLeader}</option>
            <option value="none">{c.filters.noLeader}</option>
            {leaders.map(l => (
              <option key={l.userId} value={String(l.userId)}>
                {l.name ?? "Someone"}
              </option>
            ))}
          </select>
          <input
            type="search"
            aria-label={c.filters.search}
            placeholder={c.filters.search}
            className={`${select} min-w-[200px] flex-1`}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <span className="text-xs text-typography-700">{c.filters.newest}</span>
        </div>
        <div className="overflow-x-auto bg-white">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-typography-700">
                {[
                  c.columns.code,
                  c.columns.title,
                  c.columns.type,
                  c.columns.status,
                  c.columns.pieces,
                  c.columns.leader,
                  c.columns.updated,
                ].map(h => (
                  <th
                    key={h}
                    className="whitespace-nowrap border-0 border-b border-solid border-border-light px-3 py-2 font-normal"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map(i => (
                <tr
                  key={i.code}
                  className={`cursor-pointer hover:bg-[#f4f4f4] ${open === i.code ? "bg-[#edf5ff]" : ""}`}
                  onClick={() => setParams({ open: i.code })}
                >
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{i.code}</td>
                  <td className="max-w-[320px] truncate px-3 py-2">
                    <button
                      type="button"
                      className="max-w-full truncate border-0 bg-transparent p-0 text-left text-sm text-typography-900"
                      onClick={e => {
                        e.stopPropagation();
                        setParams({ open: i.code });
                      }}
                    >
                      {i.title}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-typography-700">
                    {i.type ?? ""}
                  </td>
                  <td className="px-3 py-2">
                    <StatusChip status={i.status} />
                  </td>
                  <td className="px-3 py-2">
                    <PieceSquares locked={i.pieces.locked} needed={i.pieces.needed} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{i.leader?.name ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-typography-700">
                    {shortDate(i.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <p className="m-0 p-4 text-sm text-typography-700">{c.noMatch}</p>}
        </div>
        <p className="m-0 flex flex-wrap items-center gap-3 text-xs text-typography-700">
          <span>{c.footer(shown.length, items.length)}</span>
          {canOpenOld && (
            <Link to={ROUTES.ROADMAP} className="text-primary-500">
              {c.oldRoadmap}
            </Link>
          )}
        </p>
      </div>
      {open && <Preview code={open} onClose={() => setParams({})} />}
    </div>
  );
};

/** The preview: case, evidence, who shaped it, then the leader, then documents. */
const Preview: React.FC<{ code: string; onClose: () => void }> = ({ code, onClose }) => {
  const { data: o, isLoading, isError } = useGetHubOpportunityQuery(code);
  return (
    <aside
      className="flex w-full max-w-[440px] shrink-0 flex-col gap-4 overflow-y-auto border-0 border-l border-solid border-border-light bg-white p-5"
      aria-label={code}
      data-testid="opportunity-preview"
    >
      <div className="flex items-center gap-3 text-xs text-typography-700">
        <span className="flex-1">{o ? metaLine(o) : code}</span>
        <Link to={hubPath.opportunity(code)} className="text-primary-500">
          {c.preview.openFull}
        </Link>
        <button
          type="button"
          aria-label={c.preview.close}
          className="border-0 bg-transparent p-0 text-lg leading-none"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {isLoading && <p className="m-0 text-sm text-typography-700">{c.loading}</p>}
      {isError && <p className="m-0 text-sm text-typography-700">{c.notFound}</p>}
      {o && (
        <>
          <h2 className="m-0 text-lg font-semibold text-typography-900">{o.title}</h2>
          <CaseBlock opportunity={o} />
          <LeaderChoice opportunity={o} compact />
          <DocumentList opportunity={o} />
          <Decisions opportunity={o} initial={2} title={c.decisions.title} />
        </>
      )}
    </aside>
  );
};
