import React from "react";

import type { HubLeaderDecision, HubNeedsYou, HubUpdate } from "@api/productHubNeedsYou";

import { decisionCardCopy as dc } from "../copy";
import { hubPath } from "../hubRoutes";

/**
 * What Needs you's pages, Home and the decision views share about what is waiting: how a question or
 * a decision is opened, which updates are decisions, and the ✓ that marks an update read.
 */

/** Opening a question or a decision in Needs you: `?q=` for a question, `?d=` for a decision. */
export const NEEDS_QUESTION_PARAM = "q";
export const NEEDS_DECISION_PARAM = "d";

/** An update that asks something of me rather than telling me something. */
const isDecision = (u: HubUpdate): boolean => u.kind === "choose_leader";

/**
 * The Opportunity an update names: ally-be's own `opportunityCode` (joined by id), else, for
 * updates written before that column, the code in the text outside the quoted title.
 */
export const decisionCode = (u: HubUpdate): string | null =>
  u.opportunityCode ?? /\bOPP-\d+\b/.exec(u.text.replace(/"[^"]*"/g, '""'))?.[0] ?? null;

/** A leader choice waiting on me, drawn as the `choose_leader` update it stands for. */
const leaderUpdate = (d: HubLeaderDecision): HubUpdate => ({
  id: `leader-${d.code}`,
  kind: "choose_leader",
  ideaId: d.ideaId,
  questionId: null,
  actorName: null,
  opportunityId: null,
  opportunityCode: d.code,
  text: d.text,
  unread: false,
  createdAt: d.since,
});

/**
 * "Your idea … is an Opportunity: OPP-0038. Choose its leader." (ally-be
 * `opportunity-generator.ts`): an update that only repeats a leader decision.
 */
const asksForLeader = (u: HubUpdate): boolean =>
  u.kind === "opportunity" && /Choose its leader\.\s*$/.test(u.text);

/**
 * Needs you's decisions and its updates. ally-be lists the leader choices that wait on me by the
 * rule the Roadmap list's red dot uses, so they are the decisions. An older ally-be sends no list:
 * its `choose_leader` updates are the decisions, as before.
 *
 * Updates follow the toast's rule (SinceAway's `asksYou` / `missedUpdates`): what asks something of
 * me is never an update. `choose_leader`, `passed_to_you`, `sent_back` and `reminder` are left out
 * (the decisions and questions are shown as cards), and so is an `opportunity` update that ends
 * "Choose its leader." (board B folds it into its decision). Those come back as `folded`.
 */
const ASKS_YOU = new Set<HubUpdate["kind"]>([
  "choose_leader",
  "passed_to_you",
  "sent_back",
  "reminder",
]);

export const splitNeeds = (
  data: Pick<HubNeedsYou, "updates" | "leaderDecisions"> | undefined,
): { decisions: HubUpdate[]; updates: HubUpdate[]; folded: HubUpdate[] } => {
  const all = data?.updates ?? [];
  const decisions = data?.leaderDecisions
    ? data.leaderDecisions.map(leaderUpdate)
    : all.filter(isDecision);
  const folds = (u: HubUpdate) => ASKS_YOU.has(u.kind) || asksForLeader(u);
  return {
    decisions,
    updates: all.filter(u => !folds(u)),
    folded: all.filter(folds),
  };
};

/** The Opportunity's title, as ally-be quotes it in the update (`OPP-0142 "…" needs a leader…`). */
export const decisionTitle = (u: HubUpdate): string | null => /"([^"]+)"/.exec(u.text)?.[1] ?? null;

/** The DOM id of a waiting item's card on the Needs you page, for links to scroll to. */
export const needsCardId = (id: string) => `needs-${id}`;

/** Where an update's title goes: its Opportunity, else its idea. */
export const updateHref = (u: HubUpdate): string | null =>
  u.opportunityCode
    ? hubPath.opportunity(u.opportunityCode)
    : u.ideaId
      ? hubPath.idea(u.ideaId)
      : null;

/** ✓ on an update: marks it read where it is. */
export const MarkReadButton: React.FC<{ onClick: () => void; size?: "sm" | "md" }> = ({
  onClick,
  size = "sm",
}) => (
  <button
    type="button"
    aria-label={dc.needs.markRead}
    title={dc.needs.markRead}
    onClick={onClick}
    className={`flex shrink-0 cursor-pointer items-center justify-center border border-solid border-border-medium bg-white text-sm font-semibold text-success-400 hover:bg-background-secondary ${
      size === "sm" ? "size-7" : "size-8"
    }`}
  >
    ✓
  </button>
);
