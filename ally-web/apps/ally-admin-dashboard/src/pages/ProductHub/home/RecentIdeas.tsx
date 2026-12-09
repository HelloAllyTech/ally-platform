import React from "react";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { type HubIdea, useGetHubIdeasQuery } from "@api/productHubIdeas";

import { homeCopy as c } from "../copy";
import { IdeaLink, IdeaStatusChip } from "./IdeaParts";

const SHOWN = 6;

/** Ideas in interview first (they are the ones waiting to move on), then the newest changes. */
export const recentIdeas = (ideas: HubIdea[], n = SHOWN): HubIdea[] =>
  ideas
    .filter(i => i.state !== "closed")
    .sort(
      (a, b) =>
        Number(b.state === "in_interview") - Number(a.state === "in_interview") ||
        b.updatedAt.localeCompare(a.updatedAt),
    )
    .slice(0, n);

/**
 * Home, under the composer: the few ideas you're most likely to pick up again, so the page shows
 * work and not an empty middle. The full list stays in My ideas in the left panel.
 */
export const RecentIdeas: React.FC = () => {
  const { currentData, isFetching, isError, refetch } = useGetHubIdeasQuery(null);
  const ideas = recentIdeas([...(currentData ?? [])]);

  return (
    <section
      aria-label={c.recentIdeas}
      data-testid="recent-ideas"
      className="flex min-w-0 flex-col border border-border-light bg-white"
    >
      <h2 className="m-0 px-4 pb-2 pt-3 text-base font-semibold text-typography-900">
        {c.recentIdeas}
      </h2>
      {isFetching && !currentData ? (
        <div className="border-t border-border-light px-4 py-2.5">
          <InlineLoading />
        </div>
      ) : isError ? (
        <p className="m-0 border-t border-border-light px-4 py-2.5 text-[13px] text-typography-700">
          {c.listFailed}{" "}
          <button
            type="button"
            onClick={() => void refetch()}
            className="border-0 bg-transparent p-0 text-[13px] text-primary-500 underline"
          >
            {c.retry}
          </button>
        </p>
      ) : ideas.length === 0 ? (
        <p className="m-0 border-t border-border-light px-4 py-2.5 text-[13px] text-typography-700">
          {c.recentNone}
        </p>
      ) : (
        <ul className="m-0 list-none p-0">
          {ideas.map(idea => {
            const meta = [idea.type?.name, idea.area].filter(Boolean).join(" · ");
            return (
              <li key={idea.id} className="border-t border-border-light">
                <IdeaLink
                  idea={idea}
                  className="flex items-center gap-3 px-4 py-2.5 text-typography-900 no-underline hover:bg-[#f4f4f4]"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium" title={idea.title}>
                      {idea.title}
                    </span>
                    {meta && <span className="truncate text-xs text-typography-700">{meta}</span>}
                  </span>
                  <IdeaStatusChip idea={idea} />
                </IdeaLink>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
