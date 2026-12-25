import { FC } from "react";

import {
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from "@ally-ui-mono/design-system";
import { EmptyState } from "@components";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { IosTestflightHistoryEntry } from "@types";
import { formatDateTime } from "@utils";

import { getTestflightStatusDisplay } from "../mobileReleaseStatus";

interface TestflightHistoryTableProps {
  history: IosTestflightHistoryEntry[];
  isLoading: boolean;
  isError: boolean;
  /** buildId of the build shown as "current" elsewhere on this page, if any — highlighted here too. */
  currentBuildId?: string | null;
}

export const TestflightHistoryTable: FC<TestflightHistoryTableProps> = ({
  history,
  isLoading,
  isError,
  currentBuildId,
}) => {
  if (isLoading) return <p className="text-typography-700">Loading…</p>;
  if (isError && history.length === 0) {
    return <p className="text-destructive-500">Failed to load TestFlight submission history.</p>;
  }
  if (history.length === 0) {
    return (
      <EmptyState
        title="No submissions yet"
        subtitle="No iOS build has been uploaded to TestFlight yet — check back after the next automated build."
        hideActionButton
      />
    );
  }

  return (
    <>
      <TableFrame aria-label="TestFlight submission history" dense bare>
        <TableHead>
          <TableRow header>
            <TableHeader>Version</TableHeader>
            <TableHeader>Uploaded</TableHeader>
            <TableHeader>Beta review status</TableHeader>
            <TableHeader>
              <span className="sr-only">Current build</span>
            </TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {history.map(entry => {
            const statusDisplay = getTestflightStatusDisplay(entry);
            const isCurrent = Boolean(currentBuildId && entry.buildId === currentBuildId);
            return (
              <TableRow key={entry.buildId} selected={isCurrent}>
                <TableCell top width="shrink">
                  {entry.buildVersion}
                </TableCell>
                <TableCell top width="shrink">
                  {formatDateTime(entry.uploadedDate)}
                </TableCell>
                <TableCell top width="shrink">
                  <Tag type={statusDisplay.type} size="sm">
                    {statusDisplay.label}
                  </Tag>
                </TableCell>
                <TableCell top width="shrink">
                  {isCurrent && (
                    <Tag type="blue" size="sm">
                      Current
                    </Tag>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </TableFrame>
      {isError && history.length > 0 && (
        <p className="text-sm text-destructive-500 mt-2">
          Couldn't refresh just now — showing the last known submissions.
        </p>
      )}
    </>
  );
};
