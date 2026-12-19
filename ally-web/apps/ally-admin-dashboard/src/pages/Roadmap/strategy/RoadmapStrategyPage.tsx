import React from "react";

import { useSearchParams } from "react-router-dom";

import { ContentSwitcher, SkeletonText, Switch } from "@ally-ui-mono/ui-shared";
import { useGetStrategyAgentStateQuery } from "@api";
import { StrategyQuestionsMoved } from "@pages/ProductHub/strategy/QuestionsMoved";

import { useStrategyAgentSocket } from "../../../hooks/useStrategyAgentSocket";
import { RoadmapAreaHeader } from "../components/RoadmapAreaHeader";
import { RoadmapBottomBar } from "../components/RoadmapBottomBar";
import { useRoadmapBreakpoint } from "../hooks/useRoadmapBreakpoint";
import { QuestionsView } from "./components/QuestionsView";
import { SettingsView } from "./components/SettingsView";
import { StrategyView } from "./components/StrategyView";
import { TargetsView } from "./components/targets/TargetsView";
import { copy } from "./copy";
import { useStrategyAccess } from "./hooks/useStrategyAccess";

export const STATE_POLL_MS = 30_000;

const ALL_VIEWS = ["questions", "strategy", "targets", "settings"] as const;
export type StrategyPageView = (typeof ALL_VIEWS)[number];

/** The owner gets every view (Questions first); everyone else reads the strategy. */
export const viewsFor = (isOwner: boolean): StrategyPageView[] =>
  isOwner ? [...ALL_VIEWS] : ["strategy"];

/**
 * `/roadmap/strategy` (spec §12): the strategy agent's tab. Anyone with Roadmap access reads the
 * document; the owner (`GET /me` → `isOwner`) also answers the 10 questions, keeps the list of
 * target organisations (chunk 12) and changes the settings. The view sits in `?view=`. Live updates come over the `/strategy-agent` socket, and the
 * owner's state is also polled every 30 s.
 */
export const RoadmapStrategyPage: React.FC<{
  /** A Product Hub holder answers Strategy's questions in Decisions only (owner, 2026-12-19). */
  questionsInDecisions?: boolean;
}> = ({ questionsInDecisions = false }) => {
  const phone = useRoadmapBreakpoint() === "phone";
  const { isOwner, isLoading: accessLoading } = useStrategyAccess();
  const [params, setParams] = useSearchParams();
  const views = viewsFor(isOwner);
  const requested = params.get("view");
  const view: StrategyPageView = (views as string[]).includes(requested ?? "")
    ? (requested as StrategyPageView)
    : views[0];
  const setView = (next: StrategyPageView) => {
    const p = new URLSearchParams(params);
    if (next === views[0]) p.delete("view");
    else p.set("view", next);
    setParams(p, { replace: true });
  };

  const stateQuery = useGetStrategyAgentStateQuery(undefined, {
    skip: !isOwner,
    pollingInterval: STATE_POLL_MS,
    skipPollingIfUnfocused: true,
  });
  useStrategyAgentSocket(!accessLoading);
  const state = isOwner ? stateQuery.data : undefined;

  let body: React.ReactNode;
  if (accessLoading) {
    body = (
      <div aria-busy="true" aria-label={copy.loading}>
        <SkeletonText heading width="40%" />
        <SkeletonText paragraph lineCount={6} />
      </div>
    );
  } else if (view === "questions" && questionsInDecisions) {
    // Owner, 2026-12-19: the questions are answered in Decisions only.
    body = <StrategyQuestionsMoved />;
  } else if (view === "questions") {
    body = (
      <QuestionsView
        state={state}
        isLoading={stateQuery.isLoading}
        isError={stateQuery.isError}
        onOpenSettings={() => setView("settings")}
      />
    );
  } else if (view === "targets") {
    body = <TargetsView />;
  } else if (view === "settings") {
    body = <SettingsView state={state} />;
  } else {
    body = <StrategyView isOwner={isOwner} />;
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <RoadmapAreaHeader phone={phone} current={copy.title} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className={`mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6 md:px-6 ${phone ? "pb-24" : ""}`}
        >
          <header className="flex flex-col gap-1">
            <h2 className="m-0 text-2xl font-semibold text-typography-900">{copy.title}</h2>
            <p className="m-0 max-w-3xl text-sm text-typography-600">{copy.subtitle}</p>
          </header>
          {!accessLoading && isOwner && (
            <div className="max-w-md" aria-label={copy.viewSwitcher}>
              <ContentSwitcher
                size="md"
                selectedIndex={views.indexOf(view)}
                onChange={(e: { name?: string | number }) =>
                  setView(String(e.name) as StrategyPageView)
                }
              >
                {views.map(v => (
                  <Switch key={v} name={v} text={copy.views[v]} />
                ))}
              </ContentSwitcher>
            </div>
          )}
          {body}
        </div>
      </div>
      {phone && <RoadmapBottomBar hidden={false} />}
    </div>
  );
};

export default RoadmapStrategyPage;
