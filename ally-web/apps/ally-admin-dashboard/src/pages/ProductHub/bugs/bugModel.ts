import { FeatureToggleKey, Permissions } from "@constants";
import { type BugFinding, BugFindingStatus } from "@types";
import { hasFeature, hasPermissions } from "@utils";

/**
 * The Hub's Bugs section (chunk 10l): pure rules, no React. The data and its labels are Bug
 * Hunter's (`pages/BugHunter/*`); this file only says who sees what and how a bug's page reads.
 */

/** Who may see Bugs in the Hub: whoever could open the old Roadmap's Bugs tab. */
export const canSeeHubBugs = (permissions: string[], features: string[]): boolean =>
  hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
  hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP);

/**
 * Whether the old Roadmap's Bugs tab moves into the Hub for this person: they hold the Hub and
 * pass the old tab's gate. Everyone else keeps the old tab exactly as it is.
 */
export const bugsInHub = (permissions: string[], features: string[]): boolean =>
  hasFeature(features, FeatureToggleKey.PRODUCT_HUB) && canSeeHubBugs(permissions, features);

/** Approve, Reject, Start fix, Merge and Release: Bug Hunter's own gate, as on its page. */
export const canDecideBugs = (features: string[]): boolean =>
  hasFeature(features, FeatureToggleKey.BUG_HUNTER_V2_VERDICTS);

/**
 * The labelled lines ally-be appends to a report's words (`composeBugReportDescription`), so the
 * reporter's own words can be shown on their own and the screen picked out.
 */
const TAIL_LINE =
  /^(Expected|Steps|Where|Reported from|When|How often|Impact|Identifiers|Language): /;

export interface ReportText {
  /** What the reporter wrote, as they wrote it. */
  words: string;
  /** The screen it was reported from, when the report says. */
  screen: string | null;
}

export const splitReport = (description: string): ReportText => {
  const text = description ?? "";
  const cut = text.lastIndexOf("\n\n");
  if (cut < 0) return { words: text.trim(), screen: null };
  const tail = text
    .slice(cut + 2)
    .split("\n")
    .map(l => l.trim())
    .filter(Boolean);
  if (!tail.length || !tail.every(l => TAIL_LINE.test(l))) {
    return { words: text.trim(), screen: null };
  }
  let screen: string | null = null;
  for (const line of tail) {
    const from = /^Reported from: (.+)$/.exec(line);
    if (from) screen = from[1];
    const where = /^Where: .*, reported from (.+)$/.exec(line);
    if (where) screen = where[1];
  }
  return { words: text.slice(0, cut).trim(), screen };
};

/** The first word of a name: the boards write "In Ankita's words". */
export const firstName = (name: string | null | undefined): string | null =>
  name?.trim().split(/\s+/)[0] || null;

/**
 * Where a bug is on the board's six steps: Received → Investigating → Waiting for approval →
 * Fixing → PR → Released. `null` for a bug that was closed without a fix (dismissed, rejected,
 * cancelled). Bug Hunter v2 investigates and writes its fix in one run, so a run is
 * "Investigating"; "Fixing" is a fix being carried out across repos (coordinating).
 */
export const statusStep = (finding: Pick<BugFinding, "status">): number | null => {
  switch (finding.status) {
    case BugFindingStatus.NEW:
    case BugFindingStatus.APPROVED:
    case BugFindingStatus.BLOCKED:
      return 0;
    case BugFindingStatus.QUEUED:
    case BugFindingStatus.FIXING:
    case BugFindingStatus.NEEDS_INPUT:
    case BugFindingStatus.FAILED:
      return 1;
    case BugFindingStatus.PENDING_APPROVAL:
      return 2;
    case BugFindingStatus.COORDINATING:
      return 3;
    case BugFindingStatus.PR_OPENED:
    case BugFindingStatus.MERGED:
    case BugFindingStatus.RELEASING:
    case BugFindingStatus.RELEASE_FAILED:
      return 4;
    case BugFindingStatus.RELEASED:
      return 5;
    case BugFindingStatus.DISMISSED:
    case BugFindingStatus.REJECTED:
    case BugFindingStatus.CANCELLED:
      return null;
  }
};

/** How sure Bug Hunter is, in a word. */
export const sureLevel = (confidence: number | null): "high" | "medium" | "low" | null => {
  if (confidence == null) return null;
  if (confidence >= 0.8) return "high";
  if (confidence >= 0.5) return "medium";
  return "low";
};

/** The plan section's text: the study's cause and approach when Bug Hunter recorded one. */
export const fixPlan = (finding: Pick<BugFinding, "study">): string | null => {
  const study = finding.study;
  if (!study) return null;
  const parts = [study.rootCause, study.approach].map(p => p?.trim()).filter(Boolean);
  return parts.length ? parts.join("\n\n") : null;
};

/** The context line Home shows under a bug it filed: "Admin web · Chrome · macOS · page … · 9 Dec 14:20". */
export const contextParts = (context: {
  screen?: string;
  device?: string;
  os?: string;
  clientTimestamp?: string;
}): string[] => {
  const parts: string[] = ["Admin web"];
  if (context.device) parts.push(context.device);
  if (context.os) parts.push(context.os);
  if (context.screen) parts.push(`page ${context.screen}`);
  if (context.clientTimestamp) {
    const d = new Date(context.clientTimestamp);
    if (!Number.isNaN(d.getTime())) {
      parts.push(
        `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${d.toLocaleTimeString(
          "en-GB",
          { hour: "2-digit", minute: "2-digit" },
        )}`,
      );
    }
  }
  return parts;
};
