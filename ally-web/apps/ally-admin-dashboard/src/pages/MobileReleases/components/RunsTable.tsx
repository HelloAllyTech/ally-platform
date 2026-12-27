import { FC } from "react";

import { Link as LinkIcon } from "@icons";

import {
  Button,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  type TagTone,
} from "@ally-ui-mono/design-system";
import { EmptyState } from "@components";
import { MobileReleaseRun } from "@types";
import { formatDateTime, openLinkInNewTab } from "@utils";

import { runDisplayDuration, shortSha } from "../mobileReleaseFormat";
import { getMobileReleaseRunStatusDisplay } from "../mobileReleaseStatus";

const STATUS_TONE: Record<string, TagTone> = {
  green: "success",
  red: "danger",
  magenta: "danger",
  blue: "accent",
  teal: "accent",
  purple: "accent",
  "cool-gray": "neutral",
};

interface RunsTableProps {
  runs: MobileReleaseRun[];
  isLoading: boolean;
  isError: boolean;
  isFetching?: boolean;
  emptyTitle: string;
  emptySubtitle: string;
}

/**
 * The GitHub Actions run table shape shared by every runs-based tab (Android
 * Releases, the iOS build runs inside iOS / TestFlight, App Store
 * Submissions' dispatch runs, and the unfiltered Release History) — each tab
 * just passes a different pre-filtered `runs` array so this never drifts
 * into rendering the same table five slightly different ways.
 */
export const RunsTable: FC<RunsTableProps> = ({
  runs,
  isLoading,
  isError,
  isFetching,
  emptyTitle,
  emptySubtitle,
}) => {
  if (isLoading) return <p className="text-typography-700">Loading…</p>;
  if (isError && runs.length === 0) {
    return <p className="text-destructive-500">Failed to load run history.</p>;
  }
  if (runs.length === 0) {
    return <EmptyState title={emptyTitle} subtitle={emptySubtitle} hideActionButton />;
  }

  return (
    <>
      <TableFrame aria-label="Workflow runs" bare>
        <TableHead>
          <TableRow header>
            <TableHeader>Workflow</TableHeader>
            <TableHeader>Status</TableHeader>
            <TableHeader>Triggered by</TableHeader>
            <TableHeader>Commit</TableHeader>
            <TableHeader>Started</TableHeader>
            <TableHeader>Duration</TableHeader>
            <TableHeader width="shrink" />
          </TableRow>
        </TableHead>
        <TableBody>
          {runs.map(run => {
            const statusDisplay = getMobileReleaseRunStatusDisplay(run.status, run.conclusion);
            const isActive = run.status === "queued" || run.status === "in_progress";
            return (
              <TableRow key={run.id} selected={isActive || undefined}>
                <TableCell top>{run.workflowName}</TableCell>
                <TableCell top>
                  <Tag tone={STATUS_TONE[statusDisplay.type] ?? "neutral"}>
                    {statusDisplay.label}
                  </Tag>
                </TableCell>
                <TableCell top>{run.actor}</TableCell>
                <TableCell top>
                  <span
                    title={run.headCommitMessage ?? undefined}
                    className="font-mono text-xs truncate block max-w-[320px]"
                  >
                    {shortSha(run.headSha)} — {run.headCommitMessage}
                  </span>
                </TableCell>
                <TableCell top>
                  {run.runStartedAt ? formatDateTime(run.runStartedAt) : "Queued"}
                </TableCell>
                <TableCell top>{runDisplayDuration(run)}</TableCell>
                <TableCell top width="shrink">
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    onClick={() => openLinkInNewTab(run.htmlUrl)}
                    title="View on GitHub"
                    aria-label="View run on GitHub"
                    icon={<LinkIcon size={16} />}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </TableFrame>
      {isFetching !== undefined && (
        <div className="flex items-center justify-end pt-2">
          <span className="text-sm text-typography-700">{isFetching ? "Updating…" : ""}</span>
        </div>
      )}
      {isError && runs.length > 0 && (
        <p className="text-sm text-destructive-500 mt-2">
          Couldn't refresh just now — showing the last known runs.
        </p>
      )}
    </>
  );
};
