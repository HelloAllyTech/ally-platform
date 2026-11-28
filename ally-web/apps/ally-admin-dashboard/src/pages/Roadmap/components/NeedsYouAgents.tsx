import React from "react";

import { DoubleArrowRight as ChevronRight } from "@icons";
import { Link } from "react-router-dom";

import { useMarkRoadmapNoticesReadMutation } from "@api";
import { ROUTES, en } from "@constants";
import type { RoadmapNeedsYouAgentEntry, RoadmapNeedsYouAgentKey } from "@types";

/** Where each agent line is acted on. */
const TARGET: Record<RoadmapNeedsYouAgentKey, string> = {
  suggestedDrafts: ROUTES.ROADMAP_SUGGESTED,
  pmCardStuck: ROUTES.ROADMAP_SUGGESTED,
  lessonsProposed: ROUTES.ROADMAP_SUGGESTED,
  debriefHandoff: ROUTES.DEBRIEFS_CHANGES,
  debriefHandoffFailed: ROUTES.DEBRIEFS_CHANGES,
};

/** The line for one agent entry, or null for a key this build does not know. */
export const agentLine = (entry: RoadmapNeedsYouAgentEntry): string | null => {
  const words = en.roadmapV2.needsYouAgents[entry.key];
  return typeof words === "function" ? words(Math.max(1, entry.count)) : null;
};

/**
 * Needs you's agent lines (US-40): work an agent left for a person that is not an idea yet —
 * Suggested drafts and stuck cards from the PM Agent, lessons it proposed, Debrief hand-offs
 * waiting or failed. Each line says what waits and opens where it is decided. Nothing renders
 * when nothing waits; the list below says that.
 */
export const NeedsYouAgents: React.FC<{ agents: RoadmapNeedsYouAgentEntry[] }> = ({ agents }) => {
  const [markRead] = useMarkRoadmapNoticesReadMutation();
  const lines = agents
    .map(entry => ({ entry, text: agentLine(entry) }))
    .filter((line): line is { entry: RoadmapNeedsYouAgentEntry; text: string } => !!line.text);
  if (!lines.length) return null;
  const copy = en.roadmapV2.needsYouAgents;
  return (
    <section aria-label={copy.label} className="border-b border-border-light">
      <ul className="m-0 list-none p-0">
        {lines.map(({ entry, text }) => (
          <li key={entry.key} className="border-b border-border-light last:border-b-0">
            <Link
              to={TARGET[entry.key]}
              onClick={() => {
                if (entry.noticeIds?.length) void markRead({ ids: entry.noticeIds });
              }}
              className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 text-sm text-typography-primary hover:bg-neutral-100"
            >
              <span>{text}</span>
              <span className="inline-flex shrink-0 items-center gap-1 text-primary-700">
                {copy.open}
                <ChevronRight size={16} aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};
