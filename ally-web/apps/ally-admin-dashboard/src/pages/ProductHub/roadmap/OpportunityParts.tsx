import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubOpportunity,
  type HubOpportunityStatus,
  useChooseHubLeaderMutation,
  useGetHubLeaderOptionsQuery,
} from "@api/productHubRoadmap";

import { roadmapCopy as c, shortDate } from "../copy";

export const linkButton =
  "border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";

const chipTone: Record<HubOpportunityStatus, string> = {
  needs_leader: "bg-[#fff1f1] text-[#a2191f]",
  led: "bg-[#edf5ff] text-[#0043ce]",
  revisiting: "bg-[#fcf4d6] text-[#684e00]",
};

export const StatusChip: React.FC<{ status: HubOpportunityStatus }> = ({ status }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${chipTone[status]}`}
  >
    {c.status[status]}
  </span>
);

export const metaLine = (o: Pick<HubOpportunity, "code" | "type" | "area">) =>
  [o.code, o.type, o.area].filter(Boolean).join(" · ");

/**
 * Who leads it. When I may choose: the suggested person one click away, anyone else a step
 * further. Otherwise: who leads it, or who we're waiting on.
 */
export const LeaderChoice: React.FC<{ opportunity: HubOpportunity }> = ({ opportunity: o }) => {
  const l = o.leader;
  const [changing, setChanging] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const choosing = l.canChoose && (!l.current || changing);
  const { data, isLoading } = useGetHubLeaderOptionsQuery(o.code, { skip: !choosing });
  const [choose, saving] = useChooseHubLeaderMutation();
  const people = useMemo(() => data?.people ?? [], [data]);
  const suggested = people.find(p => p.suggested && !p.current) ?? null;
  const [picked, setPicked] = useState<number | null>(null);
  const pickedId = picked ?? suggested?.userId ?? null;
  const pickedPerson = people.find(p => p.userId === pickedId) ?? null;

  const make = async (userId: number, name: string | null) => {
    try {
      await choose({ code: o.code, leaderUserId: userId }).unwrap();
      toast.success(c.leader.done(name ?? "They"));
      setChanging(false);
      setPicked(null);
    } catch (e) {
      toast.error(hubErrorMessage(e, c.leader.failed));
    }
  };

  if (!choosing) {
    if (l.current) {
      return (
        <section className="flex flex-col gap-1" data-testid="opportunity-leader">
          <p className="m-0 text-sm font-semibold text-typography-900">
            {c.leader.led(l.current.name ?? "Someone")}
          </p>
          {l.chosenBy && (
            <p className="m-0 text-xs text-typography-700">
              {c.leader.chosenBy(l.chosenBy.name ?? "Someone", shortDate(l.chosenAt))}
            </p>
          )}
          {l.canChoose && (
            <button
              type="button"
              className={`${linkButton} self-start`}
              onClick={() => setChanging(true)}
            >
              {c.leader.change}
            </button>
          )}
        </section>
      );
    }
    return (
      <section
        className="flex flex-col gap-1 border border-solid border-[#ffd7d9] bg-[#fff1f1] p-3"
        data-testid="opportunity-leader"
      >
        <p className="m-0 text-sm font-semibold text-[#a2191f]">{c.leader.needs}</p>
        <p className="m-0 text-[13px] text-typography-700">{c.leader.waiting(l.decider.name)}</p>
      </section>
    );
  }

  const others = people.filter(p => !p.current);
  const suggestedOnes = others.filter(p => p.suggested);
  const listed = expanded || suggestedOnes.length === 0 ? others : suggestedOnes;
  const name = pickedPerson?.name ?? c.leader.someoneElse;
  const row =
    "flex cursor-pointer items-center gap-2.5 border border-solid px-3 py-2.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary-500";
  return (
    <section
      aria-label={c.leader.choose}
      className="flex flex-col gap-3 border-2 border-solid border-primary-500 bg-white p-5"
      data-testid="opportunity-leader"
    >
      <h2 className="m-0 text-[18px] font-medium text-typography-900">
        {l.current ? c.leader.change : c.leader.choose}
      </h2>
      <p className="m-0 text-[14px] leading-normal text-typography-700">{c.leader.intro}</p>
      {isLoading ? (
        <p className="m-0 text-[13px] text-typography-700">{c.leader.loading}</p>
      ) : others.length === 0 ? (
        <p className="m-0 text-[13px] text-typography-700">{c.leader.nobody}</p>
      ) : (
        <>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1 p-0 text-[13px] text-typography-700">
              {suggestedOnes.length ? c.leader.suggestedFrom : c.leader.others}
            </legend>
            {listed.map(p => {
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
                  <span className="flex-1 text-[14px] text-typography-900">
                    {p.name ?? "Someone"}
                  </span>
                  {p.why && <span className="text-xs text-typography-700">{p.why}</span>}
                </label>
              );
            })}
            {!expanded && suggestedOnes.length > 0 && others.length > suggestedOnes.length && (
              <label className={`${row} border-[#c6c6c6] bg-white`}>
                <input
                  type="radio"
                  name={`leader-${o.code}`}
                  checked={false}
                  onChange={() => setExpanded(true)}
                />
                <span className="flex-1 text-[14px] text-typography-900">
                  {c.leader.someoneElse}
                </span>
              </label>
            )}
          </fieldset>
          <p className="m-0 bg-[#f4f4f4] px-3 py-2.5 text-[13px] text-typography-700">
            {c.leader.nextNamed(name)}
          </p>
          <button
            type="button"
            className="min-h-12 cursor-pointer border-0 bg-primary-500 text-[14px] text-white disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!pickedPerson || saving.isLoading}
            onClick={() => pickedPerson && make(pickedPerson.userId, pickedPerson.name)}
          >
            {c.leader.make(pickedPerson?.name ?? "them")}
          </button>
          {l.current && (
            <button
              type="button"
              className={`${linkButton} self-start`}
              onClick={() => setChanging(false)}
            >
              {c.leader.cancel}
            </button>
          )}
        </>
      )}
      <p className="m-0 text-xs text-typography-700">
        {l.asBackup ? c.leader.asBackup : (c.leader.why[l.decider.reason] ?? "")}
      </p>
    </section>
  );
};
