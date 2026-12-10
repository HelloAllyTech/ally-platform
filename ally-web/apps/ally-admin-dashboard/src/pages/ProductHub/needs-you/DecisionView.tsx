import React, { useMemo, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import type { HubUpdate } from "@api/productHubNeedsYou";
import {
  type HubOpportunity,
  useChooseHubLeaderMutation,
  useGetHubLeaderOptionsQuery,
  useGetHubOpportunityQuery,
} from "@api/productHubRoadmap";

import { liveCopy, needsYouCopy as c, roadmapCopy as rc, shortDate } from "../copy";
import { HubLoadFailed, isNotFound } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { pickerLabeller } from "../pickerLabels";
import { decisionCode } from "./NeedsQueue";

const LockIcon: React.FC<{ locked: boolean }> = ({ locked }) => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke={locked ? "#198038" : "#8d8d8d"}
    strokeWidth="1.8"
    role="img"
    aria-label={locked ? c.decision.lockedLabel : c.decision.openLabel}
    className="shrink-0"
  >
    <rect x="5" y="11" width="14" height="10" />
    <path d={locked ? "M8 11V7a4 4 0 0 1 8 0v4" : "M8 11V7a4 4 0 0 1 7.5-2"} />
  </svg>
);

const row =
  "flex cursor-pointer items-center gap-2.5 border border-solid px-3 py-2.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary-500";

/**
 * Choosing the leader, as the decision board draws it: the suggested people as rows, then
 * "Someone else…" for everyone with the Hub; one button names who you picked.
 */
const ChooseLeader: React.FC<{ opportunity: HubOpportunity }> = ({ opportunity: o }) => {
  const { data, isLoading, isError, refetch } = useGetHubLeaderOptionsQuery(o.code);
  const [choose, saving] = useChooseHubLeaderMutation();
  const people = useMemo(() => (data?.people ?? []).filter(p => !p.current), [data]);
  const suggested = people.filter(p => p.suggested);
  const [picked, setPicked] = useState<number | null>(null);
  const [everyone, setEveryone] = useState(false);
  const pickedId = picked ?? suggested[0]?.userId ?? null;
  const person = people.find(p => p.userId === pickedId) ?? null;
  const shown = everyone || suggested.length === 0 ? people : suggested;
  const name = person?.name ?? rc.leader.someoneElse;
  const labelOf = pickerLabeller(people, p => p.name ?? c.someone);

  if (isLoading) return <p className="m-0 text-[13px] text-typography-700">{rc.leader.loading}</p>;
  if (isError && !data) return <HubLoadFailed label={liveCopy.peopleFailed} onRetry={refetch} />;
  if (people.length === 0)
    return <p className="m-0 text-[13px] text-typography-700">{rc.leader.nobody}</p>;
  return (
    <>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1.5 p-0 text-xs text-typography-700">
          {suggested.length ? rc.leader.suggestedFrom : rc.leader.others}
        </legend>
        {shown.map(p => {
          const on = pickedId === p.userId;
          return (
            <label
              key={p.userId}
              className={`${row} ${on ? "border-primary-500 bg-[#edf5ff]" : "border-[#c6c6c6] bg-white"}`}
            >
              <input
                type="radio"
                name={`leader-${o.code}`}
                checked={on}
                onChange={() => setPicked(p.userId)}
              />
              <span className="text-[15px] text-typography-900">{labelOf(p)}</span>
              {p.why && <span className="text-[13px] text-typography-700">{p.why}</span>}
            </label>
          );
        })}
        {!everyone && suggested.length > 0 && people.length > suggested.length && (
          <label className={`${row} border-[#c6c6c6] bg-white`}>
            <input
              type="radio"
              name={`leader-${o.code}`}
              checked={false}
              onChange={() => setEveryone(true)}
            />
            <span className="text-[15px] text-typography-900">{rc.leader.someoneElse}</span>
          </label>
        )}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!person || saving.isLoading}
          onClick={() =>
            person &&
            choose({ code: o.code, leaderUserId: person.userId })
              .unwrap()
              .then(() => toast.success(rc.leader.done(name)))
              .catch(e => toast.error(hubErrorMessage(e, rc.leader.failed)))
          }
          className="min-h-10 cursor-pointer border-0 bg-primary-500 px-5 text-[14px] text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {rc.leader.make(name)}
        </button>
        <span className="min-w-0 flex-[1_1_220px] text-[13px] text-typography-700">
          {c.decision.next(name)}
        </span>
      </div>
    </>
  );
};

/**
 * A decision open in Needs you (canvas: PassedQuestion, "Needs you · decision open"): pick a
 * leader for an Opportunity, with its summary and documents beside the choice.
 */
export const DecisionView: React.FC<{ update: HubUpdate }> = ({ update }) => {
  const code = decisionCode(update);
  const {
    data: o,
    isLoading,
    isError,
    error,
    refetch,
  } = useGetHubOpportunityQuery(code ?? "", { skip: !code });

  // No Opportunity behind it (or it's gone): the update's own words. Any other failure says so,
  // with Retry (audit 12-10 #26).
  if (!code || (isError && !o && isNotFound(error)))
    return (
      <p className="m-0 border border-solid border-border-light bg-white p-5 text-[14px] text-typography-900">
        {update.text}
      </p>
    );
  if (isError && !o)
    return (
      <div className="flex flex-col gap-2 border border-solid border-border-light bg-white p-5 text-[14px] text-typography-900">
        <p className="m-0">{update.text}</p>
        <HubLoadFailed label={liveCopy.opportunityFailed} onRetry={refetch} />
      </div>
    );
  if (isLoading || !o) return <p className="m-0 text-[14px] text-typography-700">{c.loading}</p>;

  const lockedAgo = o.lockedAt ? c.ago(o.lockedAt) : null;
  const locked = o.documents.filter(d => d.state === "locked").length;
  const l = o.leader;
  const stillMine = l.canChoose && !l.current;
  return (
    <div data-testid="needs-decision" className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="m-0 text-[20px] font-medium leading-7 text-typography-900">
          {c.decision.title(o.code)}
        </h1>
        <span className="text-[13px] text-typography-700">
          {o.title}
          {lockedAgo ? ` · ${c.decision.locked(lockedAgo)}` : ""}
        </span>
        <span className="flex-1" />
        <Link to={hubPath.opportunity(o.code)} className="text-[13px] text-primary-500">
          {c.decision.open}
        </Link>
      </div>
      <div className="flex flex-wrap items-start gap-6">
        <section
          aria-label={c.decision.choose}
          className="flex min-w-0 flex-[999_1_420px] flex-col gap-3 border border-solid border-primary-500 bg-white p-[18px]"
        >
          {stillMine ? (
            <>
              <p className="m-0 text-[14px] leading-normal text-typography-900">
                {c.decision.intro}
              </p>
              <ChooseLeader opportunity={o} />
              <p className="m-0 text-xs text-typography-700">
                {l.asBackup ? rc.leader.asBackup : (rc.leader.why[l.decider.reason] ?? "")}
              </p>
            </>
          ) : (
            <p className="m-0 text-[14px] text-typography-900">
              {l.current ? rc.leader.led(l.current.name ?? c.someone) : c.decision.gone}
            </p>
          )}
        </section>
        <aside className="flex min-w-0 max-w-[400px] flex-[1_1_300px] flex-col gap-4">
          <section className="border border-solid border-border-light bg-white px-4 py-3">
            <h2 className="m-0 mb-1.5 text-[14px] font-semibold text-typography-900">
              {c.decision.summary}
            </h2>
            <p className="m-0 text-[13px] leading-[1.55] text-typography-900">
              {o.case || c.decision.noCase}
            </p>
          </section>
          <section
            className="border border-solid border-border-light bg-white"
            data-testid="decision-documents"
          >
            <h2 className="m-0 px-4 pb-2 pt-3 text-[14px] font-semibold text-typography-900">
              {c.decision.documents} ·{" "}
              {locked === o.documents.length
                ? c.decision.allLocked
                : c.decision.someLocked(locked, o.documents.length)}
            </h2>
            {o.documents.map(d => (
              <Link
                key={d.pieceKey}
                to={hubPath.opportunityPrd(o.code, d.pieceKey)}
                className="flex items-center gap-2 border-0 border-t border-solid border-border-light px-4 py-2 text-typography-900 no-underline hover:bg-[#f4f4f4]"
              >
                <LockIcon locked={d.state === "locked"} />
                <span className="min-w-0 flex-1 break-words text-[14px]">{d.name}</span>
                <span className="whitespace-nowrap text-xs text-typography-700">
                  {c.decision.row(
                    d.met,
                    d.total,
                    d.state === "locked" ? shortDate(d.lockedAt) : null,
                  )}
                </span>
              </Link>
            ))}
          </section>
        </aside>
      </div>
    </div>
  );
};
