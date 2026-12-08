import React from "react";

import { NavLink, Navigate, Route, Routes } from "react-router-dom";

import { Button, InlineLoading } from "@ally-ui-mono/ui-shared";
import { useGetHubSettingsQuery } from "@api/productHub";

import { hubCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { OldRoadmap } from "./OldRoadmap";
import { PeopleSettings } from "./PeopleSettings";
import { PiecesSettings } from "./PiecesSettings";
import { ComingSoonTag } from "../ComingSoon";
import { HUB_SETTINGS_SECTIONS, HUB_SETTINGS_SOON } from "./sections";
import { TypesSettings } from "./TypesSettings";

const s = hubCopy.settings;

/** One line, above every section, for someone who can read Settings but not change them. */
export const ReadOnlyNotice: React.FC = () => (
  <p
    role="note"
    data-testid="hub-settings-read-only"
    className="m-0 border-l-[3px] border-[#0f62fe] bg-white px-4 py-3 text-[14px] text-typography-900"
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
        <p className="m-0 text-[14px]">{s.loadFailed}</p>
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
        className="flex shrink-0 overflow-x-auto whitespace-nowrap border-0 border-b border-solid border-border-light bg-white px-3"
      >
        {HUB_SETTINGS_SECTIONS.map(section => (
          <React.Fragment key={section.key}>
            {section.key === "old-roadmap" &&
              HUB_SETTINGS_SOON.map(soon => (
                <span
                  key={soon.key}
                  aria-disabled
                  title={s.soonTab}
                  className="flex shrink-0 cursor-not-allowed items-center gap-1.5 p-3 text-[14px] text-[#8d8d8d]"
                >
                  {soon.label} <ComingSoonTag />
                </span>
              ))}
            <NavLink
              to={hubPath.settings(section.key)}
              className={({ isActive }) =>
                `relative shrink-0 p-3 text-[14px] no-underline ${
                  isActive
                    ? "font-medium text-typography-900 shadow-[inset_0_-2px_0_#0f62fe]"
                    : "text-typography-700 hover:text-typography-900"
                }`
              }
            >
              {section.label}
            </NavLink>
          </React.Fragment>
        ))}
      </nav>
      <div className="flex min-w-0 flex-col gap-4 px-6 pb-8 pt-4">{body}</div>
    </div>
  );
};
