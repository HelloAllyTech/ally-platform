import React, { useState } from "react";

import type { HubOpportunity, HubOpportunityStatus } from "@api/productHubRoadmap";

import { LeaderDecisionCard } from "../components/DecisionCardLeader";
import { roadmapCopy as c, shortDate } from "../copy";

export const linkButton =
  "border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";

export const primaryButton =
  "min-h-9 border-0 bg-primary-500 px-4 text-sm text-white hover:bg-primary-600 disabled:opacity-50";
// Used by a Hub-born Opportunity's menu actions (chunk 10d).
export const secondaryButton =
  "min-h-9 border border-solid border-primary-500 bg-white px-4 text-sm text-primary-500 hover:bg-primary-50 disabled:opacity-50";

const chipTone: Record<HubOpportunityStatus, string> = {
  needs_leader: "bg-destructive-50 text-destructive-600",
  led: "bg-primary-50 text-primary-600",
  revisiting: "bg-warning-50 text-warning-600",
  settled: "bg-background-secondary text-typography-700",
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
 * Who leads it, at the top of the right column (board D). When I may choose and nobody leads it:
 * the shared decision card in place, the people as options, the suggested one Recommended,
 * "Someone else: type a name" to search everyone, and "Make X the leader". Once chosen: "Led by X
 * · Change", and Change opens the same card in place (no dialog). Otherwise: who leads it, or who
 * we're waiting on. Who may decide is unchanged (ally-be decides).
 */
export const LeaderChoice: React.FC<{ opportunity: HubOpportunity }> = ({ opportunity: o }) => {
  const l = o.leader;
  const [changing, setChanging] = useState(false);
  const why = l.asBackup ? c.leader.asBackup : (c.leader.why[l.decider.reason] ?? null);
  const line = "flex flex-wrap items-center gap-x-3 gap-y-1.5 border border-solid px-4 py-3";

  if (l.current) {
    return (
      <div className="flex flex-col gap-2">
        <section
          className={`${line} border-border-light bg-white`}
          data-testid="opportunity-leader"
        >
          <span className="text-sm font-semibold text-typography-900">
            {c.leader.led(l.current.name ?? "Someone")}
          </span>
          {l.canChoose && !changing && (
            <button
              type="button"
              className={`${linkButton} cursor-pointer`}
              onClick={() => setChanging(true)}
            >
              {c.leader.changeShort}
            </button>
          )}
          {l.chosenBy && (
            <span className="basis-full text-xs text-typography-700">
              {c.leader.chosenBy(l.chosenBy.name ?? "Someone", shortDate(l.chosenAt))}
            </span>
          )}
        </section>
        {l.canChoose && changing && (
          <LeaderDecisionCard
            code={o.code}
            title={o.title}
            changing
            why={why}
            onCancel={() => setChanging(false)}
            testId="leader-change"
          />
        )}
      </div>
    );
  }
  if (!l.canChoose) {
    return (
      <section
        className={`${line} border-destructive-100 bg-destructive-50`}
        data-testid="opportunity-leader"
      >
        <span className="text-sm font-semibold text-destructive-600">{c.leader.needs}</span>
        <span className="text-sm text-typography-700">{c.leader.waiting(l.decider.name)}</span>
      </section>
    );
  }
  return (
    <section aria-label={c.leader.choose} data-testid="opportunity-leader">
      <LeaderDecisionCard code={o.code} title={o.title} why={why} />
    </section>
  );
};

/**
 * A right-column card folded to one line until opened (board F §4, show when needed): "Details ·
 * No goal · not planned · not sized ▾", "How it was decided ›". The summary says what's inside, so
 * the reader knows whether to open it.
 */
export const FoldedCard: React.FC<{
  title: string;
  summary?: React.ReactNode;
  testId: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, summary, testId, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section
      className="flex flex-col border border-solid border-border-light bg-white"
      data-testid={testId}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        className="flex w-full cursor-pointer items-start gap-2 border-0 bg-transparent px-5 py-3 text-left hover:bg-background-secondary"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-typography-900">{title}</span>
          {summary ? (
            <span className="block text-sm text-typography-700" data-testid={`${testId}-summary`}>
              {summary}
            </span>
          ) : null}
        </span>
        <span aria-hidden className="text-sm text-typography-700">
          {open ? "▴" : "▾"}
        </span>
      </button>
      {open && <div className="flex flex-col px-5 pb-4">{children}</div>}
    </section>
  );
};
