import { FC } from "react";

import {
  TableFrame,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  type TagTone,
} from "@ally-ui-mono/design-system";
import { EmptyState } from "@components";
import { IosAppStoreReviewSubmissionEntry } from "@types";
import { formatDateTime } from "@utils";

import {
  getAppStoreReviewSubmissionStatusDisplay,
  type MobileReleaseTagType,
} from "../mobileReleaseStatus";

const TAG_TONE: Record<MobileReleaseTagType, TagTone> = {
  green: "success",
  red: "danger",
  magenta: "danger",
  blue: "accent",
  teal: "accent",
  purple: "accent",
  "cool-gray": "neutral",
};

interface AppStoreSubmissionsTableProps {
  submissions: IosAppStoreReviewSubmissionEntry[];
  isLoading: boolean;
  isError: boolean;
  /** versionString of the build shown as "current" elsewhere on this page, if any — highlighted here too. */
  currentVersionString?: string | null;
}

export const AppStoreSubmissionsTable: FC<AppStoreSubmissionsTableProps> = ({
  submissions,
  isLoading,
  isError,
  currentVersionString,
}) => {
  if (isLoading) return <p className="text-typography-700">Loading…</p>;
  if (isError && submissions.length === 0) {
    return (
      <p className="text-destructive-500">Failed to load App Store review submission history.</p>
    );
  }
  if (submissions.length === 0) {
    return (
      <EmptyState
        title="No submissions yet"
        subtitle="No iOS build has been submitted for full App Store review yet."
        hideActionButton
      />
    );
  }

  return (
    <>
      <TableFrame aria-label="App Store submissions">
        <TableHead>
          <TableRow header>
            <TableHeader>Version</TableHeader>
            <TableHeader>Submitted</TableHeader>
            <TableHeader>Status</TableHeader>
            <TableHeader />
          </TableRow>
        </TableHead>
        <TableBody>
          {submissions.map((entry, index) => {
            const statusDisplay = getAppStoreReviewSubmissionStatusDisplay(entry.state);
            const isCurrent = currentVersionString && entry.versionString === currentVersionString;
            return (
              <TableRow
                // Apple's reviewSubmissions resource has its own id, but the backend
                // doesn't surface it — submittedDate is unique per submission in practice.
                key={`${entry.submittedDate}-${index}`}
                selected={Boolean(isCurrent)}
              >
                <TableCell top>{entry.versionString}</TableCell>
                <TableCell top>{formatDateTime(entry.submittedDate)}</TableCell>
                <TableCell top>
                  <Tag tone={TAG_TONE[statusDisplay.type]}>{statusDisplay.label}</Tag>
                </TableCell>
                <TableCell top>{isCurrent && <Tag tone="accent">Current</Tag>}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </TableFrame>
      {isError && submissions.length > 0 && (
        <p className="text-sm text-destructive-500 mt-2">
          Couldn't refresh just now — showing the last known submissions.
        </p>
      )}
    </>
  );
};
