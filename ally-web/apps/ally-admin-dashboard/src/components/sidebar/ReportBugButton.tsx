import React, { useState } from "react";

import { Debug } from "@icons";
import { createPortal } from "react-dom";

import { Tooltip } from "@ally-ui-mono/ui-shared";
import { en } from "@constants";
import { MyBugReportsModal } from "@pages/Roadmap/components/MyBugReportsModal";
import { ReportBugModal } from "@pages/Roadmap/components/ReportBugModal";

/**
 * "Report a bug", in the sidebar's quick actions beside notifications and the light/dark switch
 * (2026-12-03). It used to be a bug icon in the Roadmap's header, so a bug could only be reported
 * from one section; here it is on every screen. It opens the staff bug report form full-screen, right
 * where the reporter is, and the form's toast points at "Your bug reports". Any signed-in user may
 * file one (the endpoint takes any logged-in user).
 *
 * The form is portalled to <body>: rendered here, inside the sidebar's stacking context, it would
 * sit under the page.
 */
export const ReportBugButton: React.FC = () => {
  const [formOpen, setFormOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const label = en.roadmapV2.newIdea.reportBug;
  return (
    <>
      <Tooltip label={label} align="right">
        <button
          type="button"
          onClick={() => setFormOpen(true)}
          aria-label={label}
          data-testid="report-bug-button"
          className="text-typography-secondary hover:text-primary-500 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full transition hover:bg-background-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500"
        >
          <Debug size={22} aria-hidden="true" />
        </button>
      </Tooltip>
      {formOpen &&
        createPortal(
          <ReportBugModal
            onClose={() => setFormOpen(false)}
            onSeeReports={() => setReportsOpen(true)}
          />,
          document.body,
        )}
      {reportsOpen &&
        createPortal(
          <MyBugReportsModal open onClose={() => setReportsOpen(false)} />,
          document.body,
        )}
    </>
  );
};

export default ReportBugButton;
