import React from "react";

import { NavLink, Navigate, Route, Routes } from "react-router-dom";

import { Button, InlineLoading } from "@ally-ui-mono/ui-shared";
import { useGetHubSettingsQuery } from "@api/productHub";

import { hubCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { OldRoadmap } from "./OldRoadmap";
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

/**
 * Hub Settings (design canvas boards "SettingsPeople" and "SettingsCriteria"): the sections as
 * tabs under the Hub header, the chosen section under them at full width. One read of `GET /v1/product-hub/settings` feeds all of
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
          <Route path="old-roadmap" element={<OldRoadmap canEdit={!readOnly} />} />
          <Route path="*" element={<Navigate to={hubPath.settings("people")} replace />} />
        </Routes>
      </>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      {/* The sections as tabs across the top, so each section gets the page's full width. */}
      <nav
        aria-label={s.nav}
        className="flex shrink-0 overflow-x-auto whitespace-nowrap border-b border-border-light bg-white px-2 md:px-4"
      >
        {HUB_SETTINGS_SECTIONS.map(section => (
          <NavLink
            key={section.key}
            to={hubPath.settings(section.key)}
            className={({ isActive }) =>
              `relative shrink-0 px-3 py-3 text-sm no-underline ${
                isActive
                  ? "font-medium text-typography-900 shadow-[inset_0_-2px_0_#264D8E]"
                  : "text-typography-700 hover:text-typography-900"
              }`
            }
          >
            {section.label}
          </NavLink>
        ))}
      </nav>
      <div className="flex min-w-0 flex-col gap-4 px-4 py-5 md:px-6">{body}</div>
    </div>
  );
};
