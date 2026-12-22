import React, { useState } from "react";

import { createPortal } from "react-dom";

import { en } from "@constants";
import { MyBugReportsModal } from "@pages/Roadmap/components/MyBugReportsModal";
import { ReportBugModal } from "@pages/Roadmap/components/ReportBugModal";

import { Button } from "../HubButton";

/**
 * "Report a bug", at the top right of Product Hub Home (owner, 12-22). It used to sit in the
 * sidebar's quick actions on every screen (2026-12-03) and as a button on the Bugs list; it now
 * lives here only. It opens the staff bug report form full-screen, and the form's toast points at
 * "Your bug reports". Any signed-in user may file one (the endpoint takes any logged-in user).
 *
 * The form is portalled to <body>: rendered inside a page it could sit under the shell.
 */
export const ReportBugButton: React.FC = () => {
  const [formOpen, setFormOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const label = en.roadmapV2.newIdea.reportBug;
  return (
    <>
      <Button
        kind="tertiary"
        size="sm"
        onClick={() => setFormOpen(true)}
        data-testid="report-bug-button"
      >
        {label}
      </Button>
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
