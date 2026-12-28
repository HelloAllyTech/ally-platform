import React from "react";

import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { useGetHubRoadmapQuery, useOrderHubOpportunityMutation } from "@api/productHubRoadmap";

import { boardCopy } from "../copy";
import { useHubSignedIn } from "../useHubSignedIn";
import { DetailSelect } from "./OpportunityStage";

const c = boardCopy.order;
const AGENT = "agent";

/**
 * 12-24 (drawing 3): where an Opportunity comes in the Roadmap's order, in its Stage card:
 * "Order [6] of 10 open" and why. The people ally-be lets change it (`canOrder`: product owners
 * and whoever edits the Hub's settings) pick a place, or hand a person's choice back to the Hub
 * agent; everyone else reads it. Nothing once it is released or closed.
 */
export const OpportunityOrder: React.FC<{ code: string }> = ({ code }) => {
  const { data } = useGetHubRoadmapQuery();
  const { userId: me } = useHubSignedIn();
  const [move, moving] = useOrderHubOpportunityMutation();
  const order = data?.items.find(i => i.code === code)?.order;
  if (!data || !order) return null;
  const open = Math.max(order.position, data.items.filter(i => i.order).length);
  const who = order.setBy
    ? order.setBy.userId === me
      ? boardCopy.you
      : (order.setBy.name ?? boardCopy.someone)
    : null;
  const pick = async (value: string) => {
    const position = value === AGENT ? null : Number(value);
    try {
      await move({ code, position }).unwrap();
      toast.success(position === null ? c.released : c.moved);
      return true;
    } catch (e) {
      toast.error(hubErrorMessage(e, c.failed));
      return false;
    }
  };
  return (
    <div
      className="flex flex-col gap-0.5 border-0 border-t border-solid border-border-light pt-2"
      data-testid="opportunity-order"
    >
      <DetailSelect
        id={`order-${code}`}
        label={c.label}
        value={String(order.position)}
        options={[
          ...Array.from({ length: open }, (_, i) => ({
            value: String(i + 1),
            label: String(i + 1),
          })),
          ...(who ? [{ value: AGENT, label: c.release }] : []),
        ]}
        disabled={moving.isLoading}
        readOnly={!data.canOrder}
        onChange={pick}
        after={c.ofOpen(open)}
      />
      <p className="m-0 text-xs text-typography-700" data-testid="opportunity-order-why">
        {who ? c.byPerson(who) : order.reason ? c.byAgent(order.reason) : c.notYet}
      </p>
    </div>
  );
};
