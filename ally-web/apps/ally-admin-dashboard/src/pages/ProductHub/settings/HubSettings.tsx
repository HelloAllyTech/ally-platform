import React, { Suspense, lazy } from "react";

import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";

import { Button, Spinner } from "@ally-ui-mono/design-system";
import { useGetHubSettingsQuery } from "@api/productHub";

import { hubCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { useLooksAfterSettings, useSettingsHome } from "./access";
import { HubAgentRunPage, HubAgentRuns } from "./AgentRuns";
import { HubAgentSettings } from "./HubAgentSettings";
import { MetricsSettings } from "./Metrics";
import { OldRoadmap } from "./OldRoadmap";
import { OpportunitySettings } from "./OpportunitySettings";
import { PeopleSettings } from "./PeopleSettings";
import { SettingsTabs } from "./SettingsTabs";
import { WatchListSettings } from "./WatchList";
import { useManualAccess } from "../manual/access";

const s = hubCopy.settings;

// Settings › Manual (chunk 10j) carries the old Manual's settings sections: loaded only when opened.
const ManualSettings = lazy(() =>
  import("./ManualSettings").then(module => ({ default: module.ManualSettings })),
);

/** A link to a run's report from before 12-23. */
const OldRunLink: React.FC = () => (
  <Navigate to={hubPath.hubAgentRun(useParams().id ?? "")} replace />
);

/** The addresses these tabs had before, all of which still open the right one. */
const MOVED: Record<string, string> = {
  decisions: "opportunities",
  criteria: "opportunities",
  types: "opportunities",
  "hub-agent": "agent",
  models: "agent",
};

/**
 * Hub Settings (12-25): its three tabs, for whoever looks after Settings, and the tools this person
 * can open, the chosen one under them. ally-be sends the tabs to nobody else; their address then
 * opens the first tool.
 */
export const HubSettings: React.FC = () => {
  const { pathname } = useLocation();
  const { mine, failed, retry } = useLooksAfterSettings();
  const { data, isError, refetch } = useGetHubSettingsQuery();
  const settingsHome = useSettingsHome();
  const { known } = settingsHome;
  const home = settingsHome.home ?? hubPath.home();
  // The Manual's settings, for whoever could open the old Manual's settings drawer (chunk 10j).
  const { manage: manual, known: accessKnown } = useManualAccess();

  let body: React.ReactNode;
  if (pathname.startsWith(hubPath.settings("manual"))) {
    // Not the Hub's own Settings: its own reads and its own gate, whatever Hub Settings say.
    // Wait for the access read before sending anyone away: a direct link used to land on People.
    body = manual ? (
      <Suspense fallback={<Spinner label={s.loading} />}>
        <ManualSettings />
      </Suspense>
    ) : !accessKnown || !known ? (
      <Spinner label={s.loading} />
    ) : (
      <Navigate to={home} replace />
    );
  } else if (failed || (isError && !data)) {
    body = (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 border border-border-light bg-white p-6"
      >
        <p className="m-0 text-base">{s.loadFailed}</p>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            retry();
            void refetch();
          }}
        >
          {s.retry}
        </Button>
      </div>
    );
  } else if (!known || !data) {
    body = <Spinner label={s.loading} />;
  } else {
    const away = <Navigate to={home} replace />;
    const tab = (node: React.ReactNode) => (mine ? node : away);
    body = (
      <Routes>
        <Route path="people" element={tab(<PeopleSettings />)} />
        <Route path="opportunities" element={tab(<OpportunitySettings />)} />
        <Route path="agent" element={tab(<HubAgentSettings settings={data} />)} />
        <Route path="agent/runs" element={tab(<HubAgentRuns />)} />
        <Route path="agent/runs/:id" element={tab(<HubAgentRunPage />)} />
        {/* 12-29: everyone in the Hub may read them; ally-be says who changes them. */}
        <Route path="metrics" element={<MetricsSettings />} />
        <Route path="watch-list" element={<WatchListSettings />} />
        <Route path="old-roadmap" element={<OldRoadmap canEdit={data.canEdit} />} />
        {Object.entries(MOVED).map(([from, to]) => (
          <Route key={from} path={from} element={<Navigate to={hubPath.settings(to)} replace />} />
        ))}
        <Route path="hub-agent/runs/:id" element={<OldRunLink />} />
        {/* 12-23: the unread updates are at the bottom of Home. */}
        <Route path="notifications" element={<Navigate to={hubPath.home()} replace />} />
        <Route path="*" element={away} />
      </Routes>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <SettingsTabs />
      <div className="flex min-w-0 flex-col gap-4 px-6 pb-8 pt-4 max-md:px-3">{body}</div>
    </div>
  );
};
