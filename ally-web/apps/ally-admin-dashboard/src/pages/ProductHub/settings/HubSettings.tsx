import React, { Suspense, lazy } from "react";

import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";

import { useGetHubSettingsQuery } from "@api/productHub";

import { hubCopy } from "../copy";
import { Button } from "../HubButton";
import { hubPath } from "../hubRoutes";
import { DecisionRules } from "./DecisionRules";
import { HubAgentRunPage, HubAgentSettings } from "./HubAgentSettings";
import { OldRoadmap } from "./OldRoadmap";
import { PeopleSettings } from "./PeopleSettings";
import { SettingsTabs } from "./SettingsTabs";
import { InlineLoading } from "../HubControls";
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

/** One line, above every section, for someone who can read Settings but not change them. */
export const ReadOnlyNotice: React.FC = () => (
  <p
    role="note"
    data-testid="hub-settings-read-only"
    className="m-0 border-l-[3px] border-primary-500 bg-white px-4 py-3 text-base text-typography-900"
  >
    {s.readOnly}
  </p>
);

/**
 * Hub Settings (design canvas boards "SettingsPeople" and "SettingsCriteria"): the sections, and
 * since 12-15 the tools, as tabs under the Hub's tabs (`SettingsTabs`), the chosen section under them at full width. One read of `GET /v1/product-hub/settings` feeds all of
 * them; `canEdit` decides whether anything can be changed.
 */
export const HubSettings: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetHubSettingsQuery();
  const readOnly = !data?.canEdit;
  const { pathname } = useLocation();
  // The Manual's settings, for whoever could open the old Manual's settings drawer (chunk 10j).
  const { manage: manual, known: accessKnown } = useManualAccess();

  let body: React.ReactNode;
  if (pathname.startsWith(hubPath.settings("manual"))) {
    // Not the Hub's own Settings: its own reads and its own gate, whatever Hub Settings say.
    // Wait for the access read before sending anyone away: a direct link used to land on People.
    body = manual ? (
      <Suspense fallback={<InlineLoading description={s.loading} />}>
        <ManualSettings />
      </Suspense>
    ) : !accessKnown ? (
      <InlineLoading description={s.loading} />
    ) : (
      <Navigate to={hubPath.settings("people")} replace />
    );
  } else if (isLoading) {
    body = <InlineLoading description={s.loading} />;
  } else if (isError || !data) {
    body = (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 border border-border-light bg-white p-6"
      >
        <p className="m-0 text-base">{s.loadFailed}</p>
        <Button kind="tertiary" size="sm" onClick={() => refetch()}>
          {s.retry}
        </Button>
      </div>
    );
  } else {
    body = (
      <>
        {readOnly && <ReadOnlyNotice />}
        <Routes>
          <Route index element={<Navigate to={hubPath.settings("people")} replace />} />
          <Route path="people" element={<PeopleSettings settings={data} readOnly={readOnly} />} />
          {/* 12-23: the unread updates are at the bottom of Home. */}
          <Route path="notifications" element={<Navigate to={hubPath.home()} replace />} />
          <Route
            path="decisions"
            element={
              <DecisionRules
                readOnly={readOnly}
                homeReportsBugs={!!data.general.composerReportsBugs}
              />
            }
          />
          {/* 12-23: the two tabs this page replaced; old links land on it. */}
          <Route
            path="criteria"
            element={<Navigate to={hubPath.settings("decisions")} replace />}
          />
          <Route path="types" element={<Navigate to={hubPath.settings("decisions")} replace />} />
          <Route path="old-roadmap" element={<OldRoadmap canEdit={!readOnly} />} />
          {/* 12-23: the Hub agent and the models in one tab, for people who edit Settings only. */}
          <Route
            path="agent"
            element={
              readOnly ? (
                <Navigate to={hubPath.settings("people")} replace />
              ) : (
                <HubAgentSettings settings={data} />
              )
            }
          />
          <Route
            path="agent/runs/:id"
            element={
              readOnly ? <Navigate to={hubPath.settings("people")} replace /> : <HubAgentRunPage />
            }
          />
          <Route path="hub-agent" element={<Navigate to={hubPath.settings("agent")} replace />} />
          <Route path="hub-agent/runs/:id" element={<OldRunLink />} />
          <Route path="models" element={<Navigate to={hubPath.settings("agent")} replace />} />
          <Route path="*" element={<Navigate to={hubPath.settings("people")} replace />} />
        </Routes>
      </>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      {/* 12-15: the sections and the tools as tabs across the top, each at the page's full width. */}
      <SettingsTabs />
      <div className="flex min-w-0 flex-col gap-4 px-6 pb-8 pt-4 max-md:px-3">{body}</div>
    </div>
  );
};
