import React, { useMemo, useState } from "react";

import { toast } from "sonner";

import { Modal } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubLeaderOption,
  type HubOpportunity,
  type HubOpportunityStatus,
  useChooseHubLeaderMutation,
  useGetHubLeaderOptionsQuery,
} from "@api/productHubRoadmap";

import { liveCopy, roadmapCopy as c, shortDate } from "../copy";
import { HubLoadFailed } from "../hubLive";
import { pickerLabeller } from "../pickerLabels";

export const linkButton =
  "border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";

export const primaryButton =
  "min-h-9 border-0 bg-primary-500 px-4 text-sm text-white hover:bg-primary-600 disabled:opacity-50";
// Used by a Hub-born Opportunity's menu actions (chunk 10d).
export const secondaryButton =
  "min-h-9 border border-solid border-primary-500 bg-white px-4 text-sm text-primary-500 hover:bg-primary-50 disabled:opacity-50";

const chipTone: Record<HubOpportunityStatus, string> = {
  needs_leader: "bg-[#fff1f1] text-[#a2191f]",
  led: "bg-[#edf5ff] text-[#0043ce]",
  revisiting: "bg-[#fcf4d6] text-[#684e00]",
  settled: "bg-[#f4f4f4] text-[#525252]",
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

/** The people the decider may pick, in a small popup: suggested first, then everyone else. */
const LeaderPopup: React.FC<{
  opportunity: HubOpportunity;
  people: HubLeaderOption[];
  loading: boolean;
  /** The people couldn't be read: Retry, never "nobody can lead it". */
  onRetry?: () => unknown;
  open: boolean;
  saving: boolean;
  onClose: () => void;
  onMake: (userId: number, name: string | null) => void;
  /** The suggestion "Make leader" already offers: "someone else" starts on the next person. */
  suggestedId?: number | null;
}> = ({ opportunity: o, people, loading, onRetry, open, saving, onClose, onMake, suggestedId }) => {
  const l = o.leader;
  const others = people.filter(p => !p.current);
  const [picked, setPicked] = useState<number | null>(null);
  const pickedId =
    picked ?? (others.find(p => p.userId !== suggestedId) ?? others[0])?.userId ?? null;
  const pickedPerson = others.find(p => p.userId === pickedId) ?? null;
  const labelOf = pickerLabeller(others, p => p.name ?? "Someone");
  const row =
    "flex cursor-pointer items-center gap-2.5 border border-solid px-3 py-2.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary-500";
  return (
    <Modal
      open={open}
      modalHeading={l.current ? c.leader.change : c.leader.chooseOtherTitle}
      primaryButtonText={c.leader.make(pickedPerson?.name ?? "them")}
      secondaryButtonText={c.leader.cancel}
      primaryButtonDisabled={!pickedPerson || saving}
      onRequestSubmit={() => pickedPerson && onMake(pickedPerson.userId, pickedPerson.name)}
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-3" data-testid="leader-popup">
        <p className="m-0 text-[14px] leading-normal text-typography-700">{c.leader.intro}</p>
        {loading ? (
          <p className="m-0 text-[13px] text-typography-700">{c.leader.loading}</p>
        ) : onRetry ? (
          <HubLoadFailed label={liveCopy.peopleFailed} onRetry={onRetry} />
        ) : others.length === 0 ? (
          <p className="m-0 text-[13px] text-typography-700">{c.leader.nobody}</p>
        ) : (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1 p-0 text-[13px] text-typography-700">
              {others.some(p => p.suggested) ? c.leader.suggestedFrom : c.leader.others}
            </legend>
            {others.map(p => {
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
                  <span className="flex-1 text-[14px] text-typography-900">{labelOf(p)}</span>
                  {p.why && <span className="text-xs text-typography-700">{p.why}</span>}
                </label>
              );
            })}
          </fieldset>
        )}
        {pickedPerson && (
          <p className="m-0 bg-[#f4f4f4] px-3 py-2.5 text-[13px] text-typography-700">
            {c.leader.nextNamed(pickedPerson.name ?? "They")}
          </p>
        )}
        <p className="m-0 text-xs text-typography-700">
          {l.asBackup ? c.leader.asBackup : (c.leader.why[l.decider.reason] ?? "")}
        </p>
      </div>
    </Modal>
  );
};

/**
 * Who leads it, as one line at the top of the right column. When I may choose and nobody leads it:
 * "Needs a leader · Suggested: <name>", with Make leader (one click) and Choose someone else (a
 * small popup with everyone I may pick and why). Once chosen: "Led by X · Change". Otherwise: who
 * leads it, or who we're waiting on. Who may decide is unchanged (ally-be decides).
 */
export const LeaderChoice: React.FC<{ opportunity: HubOpportunity }> = ({ opportunity: o }) => {
  const l = o.leader;
  const [popup, setPopup] = useState(false);
  const wantsOptions = l.canChoose && (!l.current || popup);
  const { data, isLoading, isError, refetch } = useGetHubLeaderOptionsQuery(o.code, {
    skip: !wantsOptions,
  });
  const [choose, saving] = useChooseHubLeaderMutation();
  const people = useMemo(() => data?.people ?? [], [data]);
  const suggested = people.find(p => p.suggested && !p.current) ?? null;

  const make = async (userId: number, name: string | null) => {
    try {
      await choose({ code: o.code, leaderUserId: userId }).unwrap();
      toast.success(c.leader.done(name ?? "They"));
      setPopup(false);
    } catch (e) {
      toast.error(hubErrorMessage(e, c.leader.failed));
    }
  };

  const line = "flex flex-wrap items-center gap-x-3 gap-y-1.5 border border-solid px-4 py-3";
  const popupEl = l.canChoose && (
    <LeaderPopup
      key={popup ? "open" : "closed"}
      opportunity={o}
      people={people}
      loading={isLoading}
      onRetry={isError && !data ? refetch : undefined}
      open={popup}
      saving={saving.isLoading}
      onClose={() => setPopup(false)}
      onMake={(id, name) => void make(id, name)}
      suggestedId={l.current ? null : (suggested?.userId ?? null)}
    />
  );

  if (l.current) {
    return (
      <section className={`${line} border-border-light bg-white`} data-testid="opportunity-leader">
        <span className="text-sm font-semibold text-typography-900">
          {c.leader.led(l.current.name ?? "Someone")}
        </span>
        {l.canChoose && (
          <button
            type="button"
            className={`${linkButton} cursor-pointer`}
            onClick={() => setPopup(true)}
          >
            {c.leader.changeShort}
          </button>
        )}
        {l.chosenBy && (
          <span className="basis-full text-xs text-typography-700">
            {c.leader.chosenBy(l.chosenBy.name ?? "Someone", shortDate(l.chosenAt))}
          </span>
        )}
        {popupEl}
      </section>
    );
  }
  if (!l.canChoose) {
    return (
      <section className={`${line} border-[#ffd7d9] bg-[#fff1f1]`} data-testid="opportunity-leader">
        <span className="text-sm font-semibold text-[#a2191f]">{c.leader.needs}</span>
        <span className="text-[13px] text-typography-700">{c.leader.waiting(l.decider.name)}</span>
      </section>
    );
  }
  return (
    <section
      aria-label={c.leader.choose}
      className={`${line} border-[#ffd7d9] bg-[#fff1f1]`}
      data-testid="opportunity-leader"
    >
      <span className="text-sm font-semibold text-[#a2191f]">
        {suggested ? c.leader.needsSuggested(suggested.name ?? "Someone") : c.leader.needs}
      </span>
      <span className="flex flex-wrap items-center gap-3">
        {suggested && (
          <button
            type="button"
            className={`${primaryButton} min-h-8 cursor-pointer px-3`}
            disabled={saving.isLoading}
            onClick={() => void make(suggested.userId, suggested.name)}
          >
            {c.leader.makeLeader}
          </button>
        )}
        <button
          type="button"
          className={`${linkButton} cursor-pointer`}
          onClick={() => setPopup(true)}
        >
          {c.leader.chooseOther}
        </button>
      </span>
      {popupEl}
    </section>
  );
};
