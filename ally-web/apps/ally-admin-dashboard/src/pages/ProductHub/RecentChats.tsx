import React from "react";

import { Link, useLocation } from "react-router-dom";

import { type HubIdea, useGetHubIdeasQuery } from "@api/productHubIdeas";
import { type HubOpportunityRow, useGetHubRoadmapQuery } from "@api/productHubRoadmap";

import { hubCopy } from "./copy";
import { hubPath } from "./hubRoutes";

const c = hubCopy.panel;

export type ChatStage = keyof typeof c.chatStage;

export interface RecentChat {
  id: string;
  title: string;
  stage: ChatStage;
  href: string;
}

/** The stage tag's colours (canvas board 1): yellow asking, blue Opportunity, purple building. */
export const CHAT_STAGE_TONE: Record<ChatStage, string> = {
  not_started: "bg-background-tertiary text-gray-700",
  in_interview: "bg-warning-50 text-warning-600",
  opportunity: "bg-primary-50 text-primary-600",
  building: "bg-purple-200 text-purple-700",
  released: "bg-background-tertiary text-gray-700",
  closed: "bg-background-tertiary text-gray-700",
};

const ms = (t?: string | null) => (t ? Date.parse(t) || 0 : 0);

/**
 * My ideas as chats, newest activity first, each tagged with where it is now. An idea that is an
 * Opportunity takes its Opportunity's stage from the Roadmap feed: Building, Released, or Closed
 * once it is not being pursued or is archived.
 */
export const recentChats = (ideas: HubIdea[], feed: HubOpportunityRow[]): RecentChat[] => {
  const byIdea = new Map(feed.filter(o => o.ideaId).map(o => [o.ideaId!, o]));
  const stageOf = (idea: HubIdea): ChatStage => {
    if (idea.state !== "opportunity") return idea.state;
    const stage = byIdea.get(idea.id)?.stage ?? "to_build";
    if (stage === "building") return "building";
    if (stage === "released") return "released";
    if (stage === "not_pursuing" || stage === "archived") return "closed";
    return "opportunity";
  };
  return ideas
    .map((idea, i) => ({ idea, i, at: ms(idea.activityAt) || ms(idea.updatedAt) }))
    .sort((a, b) => b.at - a.at || a.i - b.i)
    .map(({ idea }) => ({
      id: idea.id,
      title: idea.title,
      stage: stageOf(idea),
      href: hubPath.idea(idea.id),
    }));
};

/**
 * Recent chats in the left panel (canvas "Revamp · act first"): one line each, truncated with
 * the full title on hover, and its stage tag under it. The open one is lit.
 */
export const RecentChats: React.FC<{ onNavigate?: () => void }> = ({ onNavigate }) => {
  const { pathname } = useLocation();
  const { data: ideas } = useGetHubIdeasQuery(null);
  const { data: roadmap } = useGetHubRoadmapQuery();
  const chats = recentChats(ideas ?? [], roadmap?.items ?? []);
  if (!chats.length) return <div className="flex-1" />;
  return (
    <section
      aria-labelledby="hub-recent-chats"
      className="flex min-h-0 flex-1 flex-col border-0 border-t border-solid border-border-light"
      data-testid="hub-recent-chats"
    >
      <h2
        id="hub-recent-chats"
        className="m-0 shrink-0 px-[18px] pb-1 pt-2.5 text-xs font-semibold text-typography-700"
      >
        {c.recentChats}
      </h2>
      <ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0 pb-2">
        {chats.map(chat => {
          const open = pathname === chat.href;
          return (
            <li key={chat.id}>
              <Link
                to={chat.href}
                onClick={onNavigate}
                aria-current={open ? "page" : undefined}
                title={chat.title}
                className={`flex flex-col gap-[3px] px-[18px] py-[7px] text-typography-900 no-underline hover:bg-gray-100 ${
                  open ? "bg-gray-100" : ""
                }`}
              >
                <span className="truncate text-sm">{chat.title}</span>
                <span>
                  <span
                    className={`whitespace-nowrap px-2 py-px text-xs ${CHAT_STAGE_TONE[chat.stage]}`}
                  >
                    {c.chatStage[chat.stage]}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
