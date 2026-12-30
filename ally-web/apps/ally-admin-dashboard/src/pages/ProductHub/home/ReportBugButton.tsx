import React, { useState } from "react";

import { Debug } from "@icons";
import { createPortal } from "react-dom";

import { Button } from "@ally-ui-mono/design-system";
import { en } from "@constants";
import { MyBugReportsModal } from "@pages/ProductHub/report-bug/MyBugReportsModal";
import { ReportBugModal } from "@pages/ProductHub/report-bug/ReportBugModal";

/**
 * "Report a bug". Product Hub holders get it as a button at the top right of Hub Home (owner,
 * 12-22). Everyone else can't open the Hub, so they keep the bug icon in the sidebar's quick
 * actions (`icon`, 2026-12-03). It opens the staff bug report form full-screen, and the form's toast points at
 * "Your bug reports". Any signed-in user may file one (the endpoint takes any logged-in user).
 *
 * The form is portalled to <body>: rendered inside a page or the sidebar it could sit under the shell.
 */
export const ReportBugButton: React.FC<{ icon?: boolean }> = ({ icon = false }) => {
  const [formOpen, setFormOpen] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(false);
  const label = en.roadmapV2.newIdea.reportBug;
  return (
    <>
      {icon ? (
        <Button
          variant="ghost"
          iconOnly
          icon={<Debug aria-hidden />}
          aria-label={label}
          onClick={() => setFormOpen(true)}
          data-testid="report-bug-button"
        />
      ) : (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setFormOpen(true)}
          data-testid="report-bug-button"
        >
          {label}
        </Button>
      )}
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
