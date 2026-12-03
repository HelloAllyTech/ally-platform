import React, { useRef } from "react";

import { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";

import { BugReportForm, BugReportSubmitError, detectDeviceOs } from "@ally-ui-mono/ui-shared";
import { useCreateRoadmapBugReportMutation } from "@api";
import { en } from "@constants";
import { RoadmapBugReportContext } from "@types";

interface ReportBugModalProps {
  onClose: () => void;
  /** Opens "Your bug reports", so the toast can point at where the report's status lives. */
  onSeeReports?: () => void;
}

/**
 * "Report a bug" in the admin dashboard — the very same form end users get from helpline's
 * "Report a problem": one free-text box, posted to the same `POST /product-roadmap/bug-reports`,
 * into the same Bug Hunter pipeline. Only where it is opened from (and that it opens full-screen)
 * differs.
 *
 * It used to ask staff three required questions (what they expected, where they saw it) and a
 * page of optional ones (steps, when, how often, how bad, ids, which codebase). That was cut
 * back on 2026-11-19 to the one box: the reporter describes it in their own words, and
 * everything the app can work out for itself — screen, device, OS, time — is captured
 * silently and handed to Bug Hunter and whoever fixes it, never asked for. `source` is still
 * stamped server-side from the reporter's roles, and Bug Hunter picks the repo itself.
 */
export const ReportBugModal: React.FC<ReportBugModalProps> = ({ onClose, onSeeReports }) => {
  const location = useLocation();
  const [createBugReport] = useCreateRoadmapBugReportMutation();
  /** Whether Bug Hunter's queue already has the report: the toast says only what is true. */
  const queued = useRef(true);

  const handleSubmit = async (description: string) => {
    const context: RoadmapBugReportContext = {
      // The query string too: on the roadmap the open tab and drawer live in ?view= and
      // friends, so a bare path would not say which of its screens broke.
      screen: `${location.pathname}${location.search}`,
      ...detectDeviceOs(),
      clientTimestamp: new Date().toISOString(),
    };
    try {
      const result = await createBugReport({ description, context }).unwrap();
      queued.current = result?.queued !== false;
    } catch (error) {
      const fetchError = error as FetchBaseQueryError & { data?: { statusCode?: number } };
      const submitError: BugReportSubmitError = {
        rateLimited: fetchError?.status === 429 || fetchError?.data?.statusCode === 429,
      };
      throw submitError;
    }
  };

  return (
    <BugReportForm
      open
      fullScreen
      onClose={onClose}
      onSubmit={handleSubmit}
      onSuccess={() => {
        const copy = en.roadmapV2.newIdea;
        toast.success(queued.current ? copy.bugReportedQueued : copy.bugReportedSaved, {
          ...(onSeeReports ? { action: { label: copy.seeStatus, onClick: onSeeReports } } : {}),
        });
        onClose();
      }}
      labels={{ title: "Report a bug", submit: "Submit bug report" }}
    />
  );
};
