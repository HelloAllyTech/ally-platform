import React from "react";

import { useGetMyRoadmapBugReportsQuery } from "@api";
import { Modal } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { en } from "@constants";

import { shortDate } from "../utils/copy";

interface MyBugReportsModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * The bugs you reported and where each one stands (US-12): one plain status per report, from the
 * server, in the reporter's words. Your own reports only. A bug is its own track (Bug Hunter looks
 * at it and fixes it), so these statuses are not the idea stages.
 */
export const MyBugReportsModal: React.FC<MyBugReportsModalProps> = ({ open, onClose }) => {
  const copy = en.roadmapV2.myBugReports;
  const { data, isLoading, isError } = useGetMyRoadmapBugReportsQuery(undefined, { skip: !open });
  const reports = Array.isArray(data?.reports) ? data.reports : [];
  return (
    <Modal
      open={open}
      passiveModal
      size="sm"
      modalHeading={copy.title}
      onRequestClose={onClose}
      closeButtonLabel={copy.close}
    >
      <p className="mb-3 text-sm text-typography-secondary">{copy.intro}</p>
      {isLoading ? (
        <SkeletonText paragraph lineCount={3} />
      ) : isError ? (
        <p className="m-0 text-sm text-typography-primary" role="alert">
          {copy.loadError}
        </p>
      ) : reports.length === 0 ? (
        <p className="m-0 text-sm text-typography-secondary">{copy.empty}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {reports.map(report => (
            <li key={report.id} className="flex flex-col gap-0.5 border-b border-border-light pb-3">
              <span className="text-sm font-semibold text-typography-primary">
                {report.title || copy.untitled}
              </span>
              <span className="text-xs text-typography-secondary">
                {copy.reportedOn(shortDate(report.reportedAt))}
              </span>
              <span className="text-sm text-typography-primary" data-status={report.status.key}>
                {report.status.label}
              </span>
              <span className="text-xs text-typography-secondary">{report.status.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
};
