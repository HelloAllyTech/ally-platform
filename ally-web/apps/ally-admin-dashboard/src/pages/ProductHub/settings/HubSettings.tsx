import React from "react";

import { NavLink, Navigate, Route, Routes } from "react-router-dom";

import { Button, InlineLoading } from "@ally-ui-mono/ui-shared";
import { useGetHubSettingsQuery } from "@api/productHub";

import { hubCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { PeopleSettings } from "./PeopleSettings";
import { PiecesSettings } from "./PiecesSettings";
import { HUB_SETTINGS_SECTIONS } from "./sections";
import { TypesSettings } from "./TypesSettings";

const s = hubCopy.settings;

/** One line, above every section, for someone who can read Settings but not change them. */
export const ReadOnlyNotice: React.FC = () => (
  <p
    role="note"
    data-testid="hub-settings-read-only"
    className="m-0 border-l-[3px] border-[#0f62fe] bg-white px-4 py-3 text-sm text-typography-900"
  >
    {s.readOnly}
  </p>
);

const OldRoadmapHolding: React.FC = () => (
  <section className="flex flex-col gap-2 border border-border-light bg-white p-6">
    <h2 className="m-0 text-xl font-medium">{s.notBuilt.title}</h2>
    <p className="m-0 max-w-[60ch] text-sm text-typography-700">{s.notBuilt.body}</p>
  </section>
);

/**
 * Hub Settings (design canvas boards "SettingsPeople" and "SettingsCriteria"): the section menu
 * on the left, the section on the right. One read of `GET /v1/product-hub/settings` feeds all of
 * them; `canEdit` decides whether anything can be changed.
 */
export const HubSettings: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetHubSettingsQuery();
  const readOnly = !data?.canEdit;

  let body: React.ReactNode;
  if (isLoading) {
    body = <InlineLoading description={s.loading} />;
  } else if (isError || !data) {
    body = (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 border border-border-light bg-white p-6"
      >
        <p className="m-0 text-sm">{s.loadFailed}</p>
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
          <Route path="criteria" element={<PiecesSettings settings={data} readOnly={readOnly} />} />
          <Route path="types" element={<TypesSettings settings={data} readOnly={readOnly} />} />
          <Route path="old-roadmap" element={<OldRoadmapHolding />} />
          <Route path="*" element={<Navigate to={hubPath.settings("people")} replace />} />
        </Routes>
      </>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-wrap items-start gap-6 px-4 py-6 md:px-8 md:py-8">
      <nav
        aria-label={s.nav}
        className="flex w-full flex-col md:w-auto md:max-w-[240px] md:flex-[1_1_200px]"
      >
        <h1 className="m-0 mb-4 text-2xl font-light">{s.title}</h1>
        {/* A row that scrolls sideways on a phone, a column from md up. */}
        <div className="flex overflow-x-auto whitespace-nowrap md:flex-col md:overflow-visible">
          {HUB_SETTINGS_SECTIONS.map(section => (
            <NavLink
              key={section.key}
              to={hubPath.settings(section.key)}
              className={({ isActive }) =>
                `shrink-0 px-3 py-2.5 text-sm text-typography-900 no-underline ${
                  isActive
                    ? "bg-gray-200 font-medium shadow-[inset_0_-3px_0_#0f62fe] md:shadow-[inset_3px_0_0_#0f62fe]"
                    : "hover:bg-gray-100"
                }`
              }
            >
              {section.label}
            </NavLink>
          ))}
        </div>
      </nav>
      <div className="flex min-w-0 flex-[999_1_760px] flex-col gap-4">{body}</div>
    </div>
  );
};
