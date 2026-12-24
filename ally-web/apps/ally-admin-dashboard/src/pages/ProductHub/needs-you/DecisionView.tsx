import React from "react";

import type { HubUpdate } from "@api/productHubNeedsYou";

import { LeaderDecisionCard } from "../components/DecisionCardLeader";
import { needsYouCopy as c } from "../copy";
import { hubPath } from "../hubRoutes";
import { decisionCode, decisionTitle, needsCardId } from "./needsModel";

/**
 * A leader decision waiting in Needs you (boards A, B): the shared card in place, people as
 * options and the suggested one Recommended, and "Open PRD" for the page with the PRD
 * beside the question. `?d=` links scroll to it and light it.
 */
export const DecisionView: React.FC<{
  update: HubUpdate;
  highlight?: boolean;
  onChoose?: React.ComponentProps<typeof LeaderDecisionCard>["onChoose"];
}> = ({ update, highlight, onChoose }) => {
  const code = decisionCode(update);
  // No Opportunity behind it: the update's own words.
  if (!code)
    return (
      <p
        id={needsCardId(update.id)}
        className="m-0 border border-solid border-border-light bg-white p-4 text-base text-typography-900"
      >
        {update.text}
      </p>
    );
  return (
    <LeaderDecisionCard
      code={code}
      title={decisionTitle(update) ?? ""}
      age={c.ago(update.createdAt).replace(/ ago$/, "")}
      id={needsCardId(update.id)}
      testId="needs-decision"
      highlight={highlight}
      onChoose={onChoose}
      prdHref={hubPath.leaderDecision(code)}
    />
  );
};
