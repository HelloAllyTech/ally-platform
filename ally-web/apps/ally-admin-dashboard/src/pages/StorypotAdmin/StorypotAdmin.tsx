import React, { lazy, useMemo } from "react";

import { AdminHub, type HubSection } from "@components/admin-hub/AdminHub";
import { ROUTES } from "@constants";

import { STAFF_COPY } from "./copy";

// One explicit `import().then(m => m.X)` per panel, so each loads only when its section opens.
const Organisations = lazy(() =>
  import("./panels/OrganisationsPanel").then(m => ({ default: m.OrganisationsPanel })),
);
const Credits = lazy(() =>
  import("./panels/CreditsPanel").then(m => ({ default: m.CreditsPanel })),
);
const Templates = lazy(() =>
  import("./panels/SettingsPanels").then(m => ({ default: m.TemplatesPanel })),
);
const Safety = lazy(() =>
  import("./panels/SettingsPanels").then(m => ({ default: m.SafetyPanel })),
);
const FailedJobs = lazy(() =>
  import("./panels/SettingsPanels").then(m => ({ default: m.FailedJobsPanel })),
);
const Switches = lazy(() =>
  import("./panels/SettingsPanels").then(m => ({ default: m.SwitchesPanel })),
);
const Support = lazy(() =>
  import("./panels/SupportPanel").then(m => ({ default: m.SupportPanel })),
);

type SectionId = keyof typeof STAFF_COPY.sections;
const PANELS: [SectionId, React.ComponentType][] = [
  ["organisations", Organisations],
  ["credits", Credits],
  ["templates", Templates],
  ["safety", Safety],
  ["failed-jobs", FailedJobs],
  ["switches", Switches],
  ["support", Support],
];

/**
 * Ally staff's Storypot page: one sidebar item, behind the Storypot toggle. Staff manage
 * organisations, credits, templates, safety rules, failed jobs and switches here. They cannot
 * approve or share a video, and they see status only until they give a reason (Support).
 * ally-be checks staff access and the toggle on every request; the route only hides the page.
 */
export const StorypotAdmin: React.FC = () => {
  const sections = useMemo<HubSection<SectionId, never>[]>(
    () =>
      PANELS.map(([id, Panel]) => ({
        id,
        label: STAFF_COPY.sections[id].label,
        purpose: STAFF_COPY.sections[id].purpose,
        allowed: () => true,
        views: [{ id: "main", label: STAFF_COPY.sections[id].label, Panel }],
      })),
    [],
  );
  return (
    <AdminHub
      base={ROUTES.STORYPOT_ADMIN}
      copy={STAFF_COPY.hub}
      sections={sections}
      loading={false}
      homeId="organisations"
      testId="storypot-admin"
      testIdPrefix="sa"
    />
  );
};
