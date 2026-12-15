import React from "react";

import { Link, useLocation } from "react-router-dom";

import { type HubQuestionChat, useGetHubQuestionChatsQuery } from "@api/productHubFrontDoor";
import { type HubIdea, useGetHubIdeasQuery } from "@api/productHubIdeas";
import { type HubOpportunityRow, useGetHubRoadmapQuery } from "@api/productHubRoadmap";

import { hubCopy, shellCopy } from "./copy";
import { hubPath } from "./hubRoutes";
import { usePanelOpen } from "./shellPrefs";
import { useHubSignedIn } from "./useHubSignedIn";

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
  question: "bg-background-tertiary text-typography-900",
  note: "bg-background-tertiary text-typography-900",
  not_started: "bg-warning-50 text-warning-600",
  in_interview: "bg-warning-50 text-warning-600",
  opportunity: "bg-primary-50 text-primary-600",
  building: "bg-purple-200 text-purple-700",
  released: "bg-background-tertiary text-gray-700",
  closed: "bg-background-tertiary text-gray-700",
};

const ms = (t?: string | null) => (t ? Date.parse(t) || 0 : 0);

/**
 * My chats, newest activity first, each tagged with what it is now: my questions asked on Home
 * (Question, until one becomes an idea: 12-15) and my ideas (Idea). An idea that is an Opportunity
 * takes its Opportunity's stage from the Roadmap feed: Building, Released, or Closed once it is not
 * being pursued or is archived.
 */
export const recentChats = (
  ideas: HubIdea[],
  feed: HubOpportunityRow[],
  questions: HubQuestionChat[] = [],
): RecentChat[] => {
  const byIdea = new Map(feed.filter(o => o.ideaId).map(o => [o.ideaId!, o]));
  const stageOf = (idea: HubIdea): ChatStage => {
    if (idea.state !== "opportunity") return idea.state;
    const stage = byIdea.get(idea.id)?.stage ?? "to_build";
    if (stage === "building") return "building";
    if (stage === "released") return "released";
    if (stage === "not_pursuing" || stage === "archived") return "closed";
    return "opportunity";
  };
  // 12-15: the same list carries my notes (`kind: "note"`), tagged Note; each opens read-only.
  const asked = questions.map(q => ({
    at: ms(q.activityAt),
    chat: {
      id: q.id,
      title: q.title,
      stage: q.kind === "note" ? ("note" as const) : ("question" as const),
      href: q.kind === "note" ? hubPath.note(q.id) : hubPath.chat(q.id),
    },
  }));
  const ideaChats = ideas.map(idea => {
    // 12-15 (owner): an Opportunity's chat and its PRD are one page, its Opportunity's.
    const row = idea.state === "opportunity" ? byIdea.get(idea.id) : undefined;
    return {
      at: ms(idea.activityAt) || ms(idea.updatedAt),
      chat: {
        id: idea.id,
        title: idea.title,
        stage: stageOf(idea),
        href: row ? hubPath.opportunity(row.code) : hubPath.idea(idea.id),
      },
    };
  });
  return [...asked, ...ideaChats]
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => b.at - a.at || a.i - b.i)
    .map(x => x.chat);
};

/**
 * Recent chats as the Hub's right rail (12-15, owner): open, it is a 280px column beside the page;
 * » folds it to a thin strip with « to open it again, and the choice is kept per person. Wide
 * screens only: a phone reaches the same list from the Menu drawer.
 *
 * 12-15 (owner: "very congested"): an Opportunity's page is chat and PRD side by side, so there the
 * rail starts folded whatever was saved; « opens it for that page only, without changing the
 * saved choice.
 */
export const RecentChatsRail: React.FC = () => {
  const { userId } = useHubSignedIn();
  const [saved, setSaved] = usePanelOpen(userId);
  const { pathname } = useLocation();
  const workspace = /\/roadmap\/[^/]+\/?$/.test(pathname);
  const [openedOn, setOpenedOn] = React.useState<string | null>(null);
  const open = workspace ? openedOn === pathname : saved;
  const setOpen = (next: boolean) => {
    if (workspace) setOpenedOn(next ? pathname : null);
    else setSaved(next);
  };
  const r = shellCopy.recent;
  if (!open)
    return (
      <div
        data-testid="hub-recent-rail"
        data-open="false"
        className="hidden w-10 shrink-0 flex-col items-center border-0 border-l border-solid border-border-light bg-white pt-2 lg:flex"
      >
        <button
          type="button"
          aria-label={r.show}
          title={r.show}
          aria-expanded={false}
          onClick={() => setOpen(true)}
          data-testid="hub-recent-toggle"
          className="flex size-9 cursor-pointer items-center justify-center border-0 bg-transparent text-lg text-typography-700 hover:bg-gray-100"
        >
          «
        </button>
      </div>
    );
  return (
    <aside
      aria-label={c.recentChats}
      data-testid="hub-recent-rail"
      data-open="true"
      className="hidden w-[280px] shrink-0 flex-col border-0 border-l border-solid border-border-light bg-white lg:flex"
    >
      <RecentChats onHide={() => setOpen(false)} className="border-t-0" />
    </aside>
  );
};

/**
 * Recent chats (canvas "Revamp · act first") (canvas "Revamp · act first"): one line each, truncated with
 * the full title on hover, and its stage tag under it. The open one is lit.
 */
export const RecentChats: React.FC<{
  onNavigate?: () => void;
  /** The rail's » that folds it. */
  onHide?: () => void;
  className?: string;
}> = ({ onNavigate, onHide, className = "" }) => {
  const { pathname } = useLocation();
  const { data: ideas } = useGetHubIdeasQuery(null);
  const { data: roadmap } = useGetHubRoadmapQuery();
  const { data: questions } = useGetHubQuestionChatsQuery();
  const chats = recentChats(ideas ?? [], roadmap?.items ?? [], questions ?? []);
  const r = shellCopy.recent;
  const hide = onHide && (
    <button
      type="button"
      aria-label={r.hide}
      title={r.hide}
      aria-expanded
      onClick={onHide}
      data-testid="hub-recent-toggle"
      className="ml-auto flex size-8 cursor-pointer items-center justify-center border-0 bg-transparent text-lg text-typography-700 hover:bg-gray-100"
    >
      »
    </button>
  );
  // In the drawer, no ideas is no section at all; the rail keeps its heading and » to fold it.
  if (!chats.length && !onHide) return <div className="flex-1" />;
  if (!chats.length)
    return (
      <section
        aria-labelledby="hub-recent-chats"
        className={`flex min-h-0 flex-1 flex-col ${className}`}
        data-testid="hub-recent-chats"
      >
        <div className="flex items-center pl-[18px] pr-1 pt-1.5">
          <h2 id="hub-recent-chats" className="m-0 text-xs font-semibold text-typography-700">
            {c.recentChats}
          </h2>
          {hide}
        </div>
        <p className="m-0 px-[18px] py-2 text-sm text-typography-700">{r.none}</p>
      </section>
    );
  return (
    <section
      aria-labelledby="hub-recent-chats"
      className={`flex min-h-0 flex-1 flex-col border-0 border-t border-solid border-border-light ${className}`}
      data-testid="hub-recent-chats"
    >
      <div className="flex shrink-0 items-center pb-1 pl-[18px] pr-1 pt-1.5">
        <h2 id="hub-recent-chats" className="m-0 text-xs font-semibold text-typography-700">
          {c.recentChats}
        </h2>
        {hide}
      </div>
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
