import React, { useMemo, useState } from "react";

import { Link, useSearchParams } from "react-router-dom";

import {
  type HubOpportunityRow,
  type HubStage,
  useGetHubOpportunityQuery,
  useGetHubRoadmapQuery,
} from "@api/productHubRoadmap";

import { boardCopy as c, roadmapCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { initialsOf, useHubSignedIn } from "../useHubSignedIn";
import { stageOf } from "./listModel";
import { linkButton } from "./OpportunityParts";

/**
 * The Roadmap (revamp R4a, canvas "Roadmap", "Roadmap · list", "Roadmap · card"): every
 * Opportunity as a board, a column per stage, or as a list; a card opens a panel on the right
 * (`?open=OPP-…`) with its leader, the case, who shaped it, and the way to its PRD and chat.
 *
 * Built on what ally-be serves today. The board's idea columns (Not started, In interview), the
 * "Accepted for building" step, days in a stage and the goal filter need board data (R4b) and stay
 * hidden until then.
 */
type Column = "to_build" | "building" | "released" | "closed";
const COLUMNS: Column[] = ["to_build", "building", "released"];
const CLOSED: HubStage[] = ["not_pursuing", "archived"];
const SHOWN = 3;

const columnOf = (o: HubOpportunityRow): Column => {
  const s = stageOf(o);
  return CLOSED.includes(s) ? "closed" : (s as Column);
};

const latest = (o: HubOpportunityRow) => Date.parse(o.activityAt ?? o.updatedAt ?? o.becameAt) || 0;

export const VIEW_PARAM = "view";
export const OPEN_PARAM = "open";
export const LEADER_PARAM = "leader";
export const CLOSED_PARAM = "closed";

export const RoadmapBoard: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetHubRoadmapQuery();
  const [params, setParams] = useSearchParams();
  const { userId: me } = useHubSignedIn();
  const view = params.get(VIEW_PARAM) === "list" ? "list" : "board";
  const leader = params.get(LEADER_PARAM) ?? "anyone";
  const showClosed = params.get(CLOSED_PARAM) === "1";
  const open = params.get(OPEN_PARAM);

  const set = (key: string, value: string | null) =>
    setParams(
      p => {
        const next = new URLSearchParams(p);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: key !== OPEN_PARAM },
    );

  const all = useMemo(() => [...(data?.items ?? [])].sort((a, b) => latest(b) - latest(a)), [data]);
  const leaders = useMemo(() => {
    const seen = new Map<number, string>();
    for (const o of all)
      if (o.leader && o.leader.userId !== me) seen.set(o.leader.userId, o.leader.name ?? c.someone);
    return [...seen].sort((a, b) => a[1].localeCompare(b[1]));
  }, [all, me]);

  const rows = all.filter(o => {
    if (!showClosed && columnOf(o) === "closed") return false;
    if (leader === "anyone") return true;
    if (leader === "none") return !o.leader;
    if (leader === "me") return o.leader?.userId === me;
    return o.leader?.userId === Number(leader);
  });

  const leaderName = (o: HubOpportunityRow) =>
    !o.leader ? null : o.leader.userId === me ? c.you : (o.leader.name ?? c.someone);

  if (isLoading)
    return <p className="m-0 p-6 text-sm text-typography-700">{roadmapCopy.loading}</p>;
  if (isError)
    return (
      <div className="flex items-center gap-3 p-6 text-sm" role="alert">
        <span>{roadmapCopy.failed}</span>
        <button type="button" className={linkButton} onClick={() => refetch()}>
          {roadmapCopy.retry}
        </button>
      </div>
    );

  const columns: Column[] = showClosed ? [...COLUMNS, "closed"] : COLUMNS;
  return (
    <div data-testid="hub-roadmap-board" className="relative flex min-h-full flex-col bg-gray-200">
      <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm md:px-6">
        <div
          role="group"
          aria-label={c.viewLabel}
          className="flex border border-solid border-border-medium"
        >
          {(["board", "list"] as const).map(v => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => set(VIEW_PARAM, v === "list" ? "list" : null)}
              className={`cursor-pointer border-0 px-3.5 py-1.5 text-sm ${
                view === v ? "bg-gray-900 text-white" : "bg-white text-typography-900"
              }`}
            >
              {c.view[v]}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-typography-700">
          {c.leader}
          <select
            value={leader}
            onChange={e => set(LEADER_PARAM, e.target.value === "anyone" ? null : e.target.value)}
            className="border border-solid border-border-medium bg-white px-1.5 py-1 text-sm text-typography-900"
          >
            <option value="anyone">{c.anyone}</option>
            {me !== null && <option value="me">{c.you}</option>}
            <option value="none">{c.noLeader}</option>
            {leaders.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-typography-700">
          <input
            type="checkbox"
            checked={showClosed}
            onChange={e => set(CLOSED_PARAM, e.target.checked ? "1" : null)}
          />
          {c.showClosed}
        </label>
      </div>

      {all.length === 0 ? (
        <p
          data-testid="hub-roadmap-empty"
          className="m-0 px-4 py-6 text-sm text-typography-700 md:px-6"
        >
          {c.empty}
        </p>
      ) : view === "board" ? (
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-6 md:px-6">
          {columns.map(col => (
            <BoardColumn
              key={col}
              col={col}
              items={rows.filter(o => columnOf(o) === col)}
              open={open}
              leaderName={leaderName}
              onOpen={code => set(OPEN_PARAM, code)}
            />
          ))}
        </div>
      ) : (
        <div className="px-4 pb-6 md:px-6">
          <table
            data-testid="hub-roadmap-list"
            className="w-full border-collapse border border-solid border-border-light bg-white text-sm"
          >
            <thead>
              <tr className="text-left text-xs text-typography-700">
                {[c.cols.title, c.cols.code, c.cols.stage, c.cols.leader].map(h => (
                  <th
                    key={h}
                    className="border-0 border-b border-solid border-border-light px-3 py-2 font-semibold"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(o => (
                <tr
                  key={o.code}
                  data-testid="hub-roadmap-row"
                  className={`border-0 border-b border-solid border-border-light last:border-b-0 ${
                    open === o.code ? "bg-primary-50" : ""
                  }`}
                >
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => set(OPEN_PARAM, o.code)}
                      className="cursor-pointer border-0 bg-transparent p-0 text-left text-sm text-typography-900 hover:underline"
                    >
                      {o.title}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-typography-700">{o.code}</td>
                  <td className="px-3 py-2">
                    <StageTag col={columnOf(o)} />
                  </td>
                  <td className="px-3 py-2 text-typography-900">{leaderName(o) ?? c.noLeader}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="m-0 mt-2 text-xs text-typography-700">
            {c.listCount(rows.length, all.length, showClosed)}
          </p>
        </div>
      )}

      {open && (
        <CardPanel
          code={open}
          row={all.find(o => o.code === open) ?? null}
          me={me}
          onClose={() => set(OPEN_PARAM, null)}
        />
      )}
    </div>
  );
};

const tagTone: Record<Column, string> = {
  to_build: "bg-primary-50 text-primary-600",
  building: "bg-purple-50 text-purple-700",
  released: "bg-success-50 text-success-700",
  closed: "bg-gray-100 text-typography-700",
};

const StageTag: React.FC<{ col: Column }> = ({ col }) => (
  <span className={`whitespace-nowrap px-1.5 py-0.5 text-xs ${tagTone[col]}`}>
    {c.column[col].name}
  </span>
);

const Avatar: React.FC<{ name: string }> = ({ name }) => (
  <span
    aria-hidden
    className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-xs font-semibold text-primary-600"
  >
    {initialsOf(name)}
  </span>
);

const BoardColumn: React.FC<{
  col: Column;
  items: HubOpportunityRow[];
  open: string | null;
  leaderName: (o: HubOpportunityRow) => string | null;
  onOpen: (code: string) => void;
}> = ({ col, items, open, leaderName, onOpen }) => {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, SHOWN);
  return (
    <section
      aria-label={c.column[col].name}
      data-testid={`hub-board-${col}`}
      className="flex w-[220px] shrink-0 flex-col gap-2 bg-gray-100 p-2"
    >
      <header className="px-1">
        <div className="flex items-baseline gap-2">
          <h2 className="m-0 flex-1 text-sm font-semibold text-typography-900">
            {c.column[col].name}
          </h2>
          <span className="text-xs text-typography-700">{items.length}</span>
        </div>
        <p className="m-0 text-xs text-typography-700">{c.column[col].about}</p>
      </header>
      {shown.map(o => {
        const who = leaderName(o);
        return (
          <button
            key={o.code}
            type="button"
            data-testid="hub-board-card"
            aria-current={open === o.code ? "true" : undefined}
            onClick={() => onOpen(o.code)}
            className={`flex cursor-pointer flex-col gap-1 border border-solid bg-white p-2.5 text-left ${
              open === o.code
                ? "border-primary-500"
                : "border-border-light hover:border-border-medium"
            }`}
          >
            <span className="text-sm font-medium text-typography-900">{o.title}</span>
            <span className="text-xs text-typography-700">{o.code}</span>
            <span className="mt-1 flex items-center gap-1.5 text-xs">
              {who ? (
                <>
                  <Avatar name={o.leader?.name ?? who} />
                  <span className="truncate text-typography-900">{who}</span>
                </>
              ) : (
                <span className="text-destructive-600">{c.noLeader}</span>
              )}
            </span>
          </button>
        );
      })}
      {items.length > SHOWN && (
        <button
          type="button"
          onClick={() => setAll(v => !v)}
          className="cursor-pointer self-start border-0 bg-transparent px-1 py-0 text-xs text-primary-500 hover:underline"
        >
          {all ? c.fewer : c.more(items.length - SHOWN)}
        </button>
      )}
    </section>
  );
};

const STEPS: Column[] = ["to_build", "building", "released"];

/** One Opportunity in the panel on the right (canvas "Roadmap · card"). */
const CardPanel: React.FC<{
  code: string;
  row: HubOpportunityRow | null;
  me: number | null;
  onClose: () => void;
}> = ({ code, row, me, onClose }) => {
  const { data: o, isLoading, isError } = useGetHubOpportunityQuery(code);
  const stage: Column = o
    ? CLOSED.includes(stageOf(o))
      ? "closed"
      : (stageOf(o) as Column)
    : "to_build";
  const at = STEPS.indexOf(stage);
  const person = (p: { userId: number | null; name: string | null } | null | undefined) =>
    !p ? null : p.userId === me ? c.you : (p.name ?? c.someone);
  const raisedBy = o?.shapedBy.people.find(p => p.raisedIt) ?? row?.owner ?? null;
  const shaped = o
    ? [
        o.shapedBy.people
          .map(p => person(p))
          .filter(Boolean)
          .join(", "),
        o.shapedBy.answers ? c.answers(o.shapedBy.answers) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <>
      <button
        type="button"
        aria-label={c.close}
        onClick={onClose}
        className="fixed inset-0 z-20 cursor-default border-0 bg-gray-900/20 p-0"
      />
      <aside
        role="dialog"
        aria-label={row?.title ?? code}
        data-testid="hub-roadmap-panel"
        className="fixed inset-y-0 right-0 z-30 flex w-full max-w-[460px] flex-col border-0 border-l border-solid border-border-light bg-white shadow-lg"
        onKeyDown={e => e.key === "Escape" && onClose()}
      >
        <div className="flex items-start gap-3 px-5 pt-5">
          <div className="min-w-0 flex-1">
            <p className="m-0 text-xs text-typography-700">
              {[code, o?.type ?? row?.type].filter(Boolean).join(" · ")}
            </p>
            <h2 className="m-0 mt-1 font-serif text-xl font-normal text-typography-900">
              {o?.title ?? row?.title ?? code}
            </h2>
          </div>
          <button
            type="button"
            aria-label={c.close}
            onClick={onClose}
            autoFocus
            className="cursor-pointer border-0 bg-transparent p-1 text-lg leading-none text-typography-900"
          >
            ×
          </button>
        </div>
        {stage !== "closed" ? (
          <ol aria-label={c.stageLabel} className="m-0 mt-3 flex list-none gap-1 px-5 p-0">
            {STEPS.map((s, i) => (
              <li
                key={s}
                aria-current={i === at ? "step" : undefined}
                className={`flex-1 border-0 border-t-[3px] border-solid pt-1 text-xs ${
                  i < at
                    ? "border-primary-300 text-typography-700"
                    : i === at
                      ? "border-primary-500 font-semibold text-primary-600"
                      : "border-gray-200 text-typography-700"
                }`}
              >
                {c.column[s].name}
              </li>
            ))}
          </ol>
        ) : (
          <p className="m-0 mt-3 px-5 text-xs text-typography-700">
            <StageTag col="closed" />
          </p>
        )}
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto border-0 border-t border-solid border-border-light px-5 py-4 text-sm">
          {isLoading && <p className="m-0 text-typography-700">{roadmapCopy.loading}</p>}
          {isError && (
            <p className="m-0 text-typography-700" role="alert">
              {roadmapCopy.failed}
            </p>
          )}
          {o && (
            <>
              <dl className="m-0 grid grid-cols-[110px_1fr] gap-x-3 gap-y-2">
                <dt className="text-typography-700">{c.panel.leader}</dt>
                <dd className="m-0 text-typography-900">
                  {person(o.leader.current) ?? (
                    <span className="text-destructive-600">{c.noLeader}</span>
                  )}
                </dd>
                {raisedBy && (
                  <>
                    <dt className="text-typography-700">{c.panel.raisedBy}</dt>
                    <dd className="m-0 text-typography-900">{person(raisedBy)}</dd>
                  </>
                )}
                {o.details?.goal && (
                  <>
                    <dt className="text-typography-700">{c.panel.goal}</dt>
                    <dd className="m-0 text-typography-900">{o.details.goal.name}</dd>
                  </>
                )}
                {!o.leader.current && o.leader.decider.name && (
                  <>
                    <dt className="text-typography-700">{c.panel.next}</dt>
                    <dd className="m-0 text-typography-900">
                      {c.panel.choosesLeader(person(o.leader.decider) ?? o.leader.decider.name)}
                    </dd>
                  </>
                )}
              </dl>
              {o.case && (
                <section className="mt-4">
                  <h3 className="m-0 mb-1 text-xs font-semibold text-typography-900">
                    {c.panel.case}
                  </h3>
                  <p className="m-0 whitespace-pre-line font-serif text-base text-typography-900">
                    {o.case}
                  </p>
                </section>
              )}
              {shaped && (
                <section className="mt-4">
                  <h3 className="m-0 mb-1 text-xs font-semibold text-typography-900">
                    {c.panel.shapedBy}
                  </h3>
                  <p className="m-0 text-typography-900">{shaped}</p>
                </section>
              )}
            </>
          )}
        </div>
        <div className="flex border-0 border-t border-solid border-border-light">
          <Link
            to={hubPath.opportunityPrd(code)}
            className="flex-1 px-3 py-3.5 text-center text-sm text-typography-900 no-underline hover:bg-background-secondary"
          >
            {c.panel.readPrd}
          </Link>
          {(o?.ideaId ?? row?.ideaId) && (
            <Link
              to={hubPath.idea((o?.ideaId ?? row?.ideaId) as string)}
              className="flex-1 bg-gray-900 px-3 py-3.5 text-center text-sm text-white no-underline hover:bg-gray-800"
            >
              {c.panel.openChat}
            </Link>
          )}
          <Link
            to={hubPath.opportunity(code)}
            className="flex-1 bg-primary-500 px-3 py-3.5 text-center text-sm text-white no-underline hover:bg-primary-600"
          >
            {c.panel.openPage}
          </Link>
        </div>
      </aside>
    </>
  );
};
