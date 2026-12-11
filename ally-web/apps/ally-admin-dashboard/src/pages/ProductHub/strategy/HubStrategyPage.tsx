import React from "react";

import { Link, useNavigate } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { useGetRoadmapProductGoalsQuery, useGetStrategyAgentStateQuery } from "@api";
import { ROUTES } from "@constants";
import { ProductGoalsManager } from "@pages/Roadmap/settings/ProductGoalsManager";
import { StrategyRankingManager } from "@pages/Roadmap/settings/StrategyRankingManager";
import { QuestionsView } from "@pages/Roadmap/strategy/components/QuestionsView";
import { SettingsView } from "@pages/Roadmap/strategy/components/SettingsView";
import { StrategyView } from "@pages/Roadmap/strategy/components/StrategyView";
import { TargetsView } from "@pages/Roadmap/strategy/components/targets/TargetsView";

import { useStrategyAgentSocket } from "../../../hooks/useStrategyAgentSocket";
import { hubPath } from "../hubRoutes";
import { HUB_STRATEGY_POLL_MS, useHubStrategy, useStrategyView } from "./access";
import { strategyHubCopy as c } from "./copy";
import { StrategyPane } from "./StrategyPane";

/** Strategy › Goals (board HubStrategyGoals): product goals and strategy goals, from the old Settings. */
export const HubStrategyGoals: React.FC = () => {
  const { data: goals, isLoading } = useGetRoadmapProductGoalsQuery(undefined);
  const g = c.goals;
  return (
    <div
      className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2"
      data-testid="hub-strategy-goals"
    >
      <section className="flex flex-col gap-3 border border-solid border-border-light bg-white p-5">
        <div>
          <h3 className="m-0 font-serif text-xl font-normal text-typography-900">{g.product}</h3>
          <p className="m-0 mt-1 text-[13px] text-typography-700">{g.productHelp}</p>
        </div>
        <ProductGoalsManager goals={goals ?? []} isLoading={isLoading} />
      </section>
      {/* The editor brings its own "Product strategy goals" heading and help. */}
      <section className="flex flex-col gap-3 border border-solid border-border-light bg-white p-5">
        <StrategyRankingManager showWeights={false} />
      </section>
      <p className="m-0 text-[13px] text-typography-700 lg:col-span-2">
        {g.weights}{" "}
        <Link to={ROUTES.ROADMAP_SETTINGS} className="text-primary-500">
          {g.weightsLink}
        </Link>
      </p>
    </div>
  );
};

/**
 * `/product-hub/strategy` (board HubStrategy, 11 Dec): the old Roadmap's Strategy page inside the
 * Hub, with the same views, data and gates. The views are listed in the panel (`StrategyPane`), not
 * as tabs; the view sits in `?view=`. Live updates come over the `/strategy-agent` socket, and the
 * owner's state is polled every 30 s, as on the old page. The old page itself is unchanged.
 */
export const HubStrategyPage: React.FC = () => {
  const navigate = useNavigate();
  const { see, known, isOwner, views } = useHubStrategy();
  const view = useStrategyView(views);
  const stateQuery = useGetStrategyAgentStateQuery(undefined, {
    skip: !isOwner,
    pollingInterval: HUB_STRATEGY_POLL_MS,
    skipPollingIfUnfocused: true,
  });
  useStrategyAgentSocket(known && see);

  if (!known) {
    return (
      <div className="p-6" aria-busy="true">
        <InlineLoading description={c.loading} />
      </div>
    );
  }
  if (!see) {
    return (
      <div className="p-6">
        <p
          role="note"
          className="m-0 border-l-[3px] border-[#0f62fe] bg-white px-4 py-3 text-[14px] text-typography-900"
        >
          {c.notOpen}
        </p>
      </div>
    );
  }

  const state = isOwner ? stateQuery.data : undefined;
  let body: React.ReactNode;
  if (view === "questions") {
    body = (
      <QuestionsView
        state={state}
        isLoading={stateQuery.isLoading}
        isError={stateQuery.isError}
        onOpenSettings={() => navigate(hubPath.strategy("settings"))}
      />
    );
  } else if (view === "targets") body = <TargetsView />;
  else if (view === "goals") body = <HubStrategyGoals />;
  else if (view === "settings") body = <SettingsView state={state} />;
  else body = <StrategyView isOwner={isOwner} />;

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="hub-strategy-page">
      <div className="md:hidden">
        <StrategyPane phone />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-5 md:px-6">
          <h2 className="m-0 font-serif text-2xl font-normal text-typography-900">
            {c.views[view]}
          </h2>
          {body}
        </div>
      </div>
    </div>
  );
};

export default HubStrategyPage;
