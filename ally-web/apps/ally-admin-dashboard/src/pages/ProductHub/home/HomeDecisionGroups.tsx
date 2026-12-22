import { useGetHubAgentProposalsQuery, useGetHubCandidatesQuery } from "@api/productHubGenerator";
import { type HubNeedsYou, useGetHubNeedsYouCountQuery } from "@api/productHubNeedsYou";

import { homeCopy } from "../copy";
import { hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import {
  cardTag,
  DECISIONS_TAG_PARAM,
  type DecisionKind,
  useDecisionRows,
} from "../needs-you/decisionRows";

const c = homeCopy.act.groups;

/** One row of Home's list for a kind that is decided in Decisions: its tag, a count line, where. */
export interface DecisionGroup {
  tag: string;
  tone: string;
  label: string;
  n: number;
  to: string;
}

/** The kinds Home's own rows don't hold (they came with Decisions after Home's list). */
const DECISIONS_ONLY: DecisionKind[] = ["owner", "generated", "draftQuestion", "assigned"];

/**
 * 12-22: what waits in Decisions beyond Home's own rows (the Hub agent's ideas and drafts, product
 * owner decisions, assigned work, suggestions, the agents' cards), one row per tag, counted as
 * Decisions counts its cards (a draft and its questions are one). Home said "1 thing needs you"
 * while Decisions held 18.
 */
export const useDecisionGroups = (data: HubNeedsYou | undefined): DecisionGroup[] => {
  const { rows } = useDecisionRows(data);
  const ideas = useGetHubCandidatesQuery(undefined, hubWatch(true, 60_000)).data?.candidates;
  const suggestions = useGetHubAgentProposalsQuery(undefined, hubWatch(true, 300_000)).data;
  const count = useGetHubNeedsYouCountQuery(undefined, hubWatch(true, 120_000)).data as
    | { cards?: number }
    | undefined;

  const byTag = new Map<string, { tone: string; n: number; kind: DecisionKind }>();
  const add = (kind: DecisionKind, n: number) => {
    if (n <= 0) return;
    const t = cardTag(kind);
    const at = byTag.get(t.tag) ?? { tone: t.tone, n: 0, kind };
    byTag.set(t.tag, { ...at, n: at.n + n });
  };
  for (const r of rows) if (DECISIONS_ONLY.includes(r.kind)) add(r.kind, 1);
  add("candidate", ideas?.length ?? 0);
  add("proposal", suggestions?.length ?? 0);
  const agentCards = count?.cards ?? 0;

  const groups = [...byTag.entries()].map(
    ([tag, g]): DecisionGroup => ({
      tag,
      tone: g.tone,
      n: g.n,
      label: c.line(g.kind, g.n),
      to: `${hubPath.needsYou()}?${DECISIONS_TAG_PARAM}=${encodeURIComponent(tag)}`,
    }),
  );
  if (agentCards > 0) {
    const t = cardTag("decision");
    groups.unshift({
      tag: t.tag,
      tone: t.tone,
      n: agentCards,
      label: c.agentCards(agentCards),
      to: hubPath.needsYou(),
    });
  }
  return groups;
};
