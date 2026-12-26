import React from "react";

import { RowButton, Tag, type TagTone } from "@ally-ui-mono/design-system";
import { en } from "@constants";
import { BuilderBuildRun } from "@types";

import { CollapsibleSection } from "./CollapsibleSection";
import { isIssueRun, issueRunRepo } from "./issueBuild";
import { formatCostUsd, formatRunDuration, runDidNothing, totalCostUsd } from "./runFormat";
import { BUILDER_RUN_STATUS_TAG_TYPE } from "../../motion/builderMotion";

// Carbon tag colours in the design system's words: green is good, red is bad, the cool colours
// are the accent, everything else is quiet.
const TAG_TONE: Record<string, TagTone> = {
  green: "success",
  red: "danger",
  magenta: "danger",
  blue: "accent",
  cyan: "accent",
  teal: "accent",
  purple: "accent",
  "warm-gray": "warning",
};
const tagTone = (type: string | undefined): TagTone => TAG_TONE[type ?? ""] ?? "neutral";

interface RunHistoryRailProps {
  runs: BuilderBuildRun[];
  selectedRunId: string | null;
  onSelect: (runId: string) => void;
  /**
   * Start folded. A repo chain shows each repo's build and switches the feed
   * itself, so every run — reviews and retries included — is detail there.
   */
  folded?: boolean;
}

/**
 * The session's runs as a selectable strip, so a resume or a retry does not
 * make an earlier run's transcript unreachable — {@link BuildView} keeps a
 * per-run event cache, and this is what switches which run's cache is on
 * screen. The live run keeps updating in the background regardless of which
 * one is selected here.
 *
 * A single-run session shows nothing: there is no history to switch between
 * yet, and a rail with one disabled-looking item would just be clutter above
 * the feed.
 *
 * Horizontal rather than a sidebar list — BuildView's column is already
 * narrow next to the PRD panel — and scrolls inside its own row once the
 * strip doesn't fit, never the page body.
 *
 * Folds, like the other sections of the view, and keeps the run count beside
 * the heading: a long session's strip is worth a line once you have stopped
 * switching between runs, and the count is the part of it still worth seeing
 * folded.
 */
export const RunHistoryRail: React.FC<RunHistoryRailProps> = ({
  runs,
  selectedRunId,
  onSelect,
  folded = false,
}) => {
  const strings = en.builder.build;

  if (runs.length <= 1) return null;

  // The number worth seeing while the strip is folded is what it all cost, not
  // how many attempts there were. Seven runs said nothing about eleven dollars.
  // Issue runs report their cost too now; one without a figure adds nothing.
  const spent = totalCostUsd(runs);
  const meta = spent > 0 ? `${runs.length} · ${formatCostUsd(String(spent))}` : String(runs.length);

  return (
    <CollapsibleSection
      heading={folded ? strings.runHistoryAllHeading : strings.runHistoryHeading}
      meta={meta}
      defaultOpen={!folded}
    >
      <div className="flex gap-2 overflow-x-auto pb-1">
        {runs.map(run => {
          const isSelected = run.id === selectedRunId;
          const duration = run.completedAt
            ? (formatRunDuration(run.dispatchedAt, run.completedAt) ?? strings.runDurationUnknown)
            : strings.runDurationLive;
          const issue = isIssueRun(run);
          // Issue builds report their cost now. One with none recorded says so
          // rather than going blank, which would read as free.
          const cost = formatCostUsd(run.costUsd) ?? (issue ? strings.costNotTracked : null);
          // See runDidNothing: a run that ended in seconds having spent nothing
          // is a footnote, and should not compete with one that spent an hour.
          const quiet = runDidNothing(run) && !isSelected;

          return (
            <div
              key={run.id}
              className={[
                "shrink-0 rounded-ds-control border",
                quiet ? "opacity-60" : "",
                isSelected ? "border-ds-accent bg-ds-accent-soft" : "border-ds-line bg-ds-surface",
              ].join(" ")}
            >
              <RowButton onClick={() => onSelect(run.id)} aria-current={isSelected}>
                <span className="flex flex-col items-start gap-1">
                  <div className="flex items-center gap-1.5">
                    <span className="min-w-0 truncate text-xs font-medium text-ds-ink">
                      {issue
                        ? strings.issueRunLabel(
                            run.sequence,
                            issueRunRepo(run),
                            run.issueNumber ?? 0,
                          )
                        : strings.runLabel(run.sequence, run.mode)}
                    </span>
                    <span className="shrink-0">
                      <Tag tone={tagTone(BUILDER_RUN_STATUS_TAG_TYPE[run.status])}>
                        {run.status === "QUEUED" && run.githubRunUrl
                          ? strings.runStatusLabels.STARTING
                          : (strings.runStatusLabels[run.status] ?? run.status)}
                      </Tag>
                    </span>
                  </div>
                  {!quiet && (
                    <div className="flex items-center gap-2 text-xs text-ds-muted">
                      <span>{duration}</span>
                      {cost && <span>{cost}</span>}
                    </div>
                  )}
                </span>
              </RowButton>
            </div>
          );
        })}
      </div>
    </CollapsibleSection>
  );
};
