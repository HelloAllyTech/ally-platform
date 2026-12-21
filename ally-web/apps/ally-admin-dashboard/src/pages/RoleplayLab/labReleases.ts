/**
 * Pure helpers for releasing Lab roleplays to organizations, so what staff read is unit-tested:
 * a wrong summary here is a roleplay counselors can't see, or can see when they shouldn't.
 */
import type {
  RoleplayLabAudience,
  RoleplayLabAudienceInput,
  RoleplayLabRelease,
  RoleplayLabReleaseEvent,
  RoleplayLabReleaseGate,
  RoleplayLabReleaseScorecard,
} from "@api";

/** The "people in no group" bucket, as ally-be names it. */
export const UNASSIGNED_GROUP_ID = "unassigned";

/** What staff choose for one organization. */
export type AudienceChoice = "hidden" | "everyone" | "groups";

/** Who sees it in one organization, in a few words. */
export const audienceSummary = (audience: RoleplayLabAudience | null | undefined): string => {
  if (!audience || audience.kind === "hidden") return "Nobody yet: pick groups";
  if (audience.kind === "everyone") return "Everyone";
  const names = audience.groups.map(g => g.name);
  if (names.length <= 2) return names.join(", ");
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
};

/** The request body for a choice; groups with none picked means nobody sees it. */
export const audienceInput = (
  choice: AudienceChoice,
  groupIds: string[],
): RoleplayLabAudienceInput => {
  if (choice === "everyone") return { everyone: true, cohortIds: [] };
  if (choice === "hidden") return { everyone: false, cohortIds: [] };
  return { everyone: false, cohortIds: [...new Set(groupIds)] };
};

/** The choice and picked groups an audience starts the control at. */
export const audienceState = (
  audience: RoleplayLabAudience | null | undefined,
): { choice: AudienceChoice; groupIds: string[] } => ({
  choice: audience?.kind ?? "hidden",
  groupIds: audience?.kind === "groups" ? audience.groups.map(g => g.id) : [],
});

/** The gate as a short tag. */
export const gateTag = (
  gate: RoleplayLabReleaseGate,
): { label: string; type: "green" | "red" | "warm-gray" | "purple" } => {
  if (gate.ok) return { label: "Ready", type: "green" };
  switch (gate.state) {
    case "failing":
      return {
        label: gate.failingSafety.length ? "Safety test failing" : "Tests failing",
        type: "red",
      };
    case "standard_failing":
      return { label: "Standard check failing", type: "red" };
    case "stale":
      return { label: "Tests out of date", type: "purple" };
    case "no_scorecard":
      return { label: "Scorecard not run", type: "warm-gray" };
    case "gap_too_small":
      return { label: "Skill gap too small", type: "red" };
    case "over_budget":
      return { label: "Over budget", type: "red" };
    case "unsigned":
      return { label: "Needs staff sign-off", type: "purple" };
    case "missing":
      return { label: "Not in the worker", type: "red" };
    default:
      return { label: "Tests not run", type: "warm-gray" };
  }
};

export type ScorecardStatus = "pass" | "fail" | "warn" | "pending";

/** One line of the release scorecard: a part of the gate and whether it passes. */
export interface ScorecardRow {
  key: "tests" | "standard" | "gap" | "budgets" | "signoff";
  status: ScorecardStatus;
  detail: string;
}

const usd = (value: number, places = 3) => `$${value.toFixed(places)}`;

/**
 * The scorecard as five lines, in the gate's order: test cases, standard checks, the skill gap,
 * budgets, staff sign-off. `formatDate` turns an ISO time into what staff read.
 */
export const scorecardRows = (
  card: RoleplayLabReleaseScorecard,
  formatDate: (iso: string) => string = iso => iso.slice(0, 10),
): ScorecardRow[] => {
  const rows: ScorecardRow[] = [];
  const t = card.tests;
  rows.push({
    key: "tests",
    status: !t.ranAt ? "pending" : t.current && t.passed === t.cases ? "pass" : "fail",
    detail:
      !t.current && t.ranAt
        ? "Results are for older code: run the cases again."
        : t.failingSafety.length
          ? `Safety case failing: ${t.failingSafety.join(", ")}`
          : `${t.passed} of ${t.cases} pass`,
  });
  const st = card.standard;
  const standardFailing = st?.checks.filter(c => c.passed === false) ?? [];
  rows.push({
    key: "standard",
    status: !st ? "pending" : standardFailing.length ? "fail" : "pass",
    detail: !st
      ? "The worker did not send the standard checks."
      : standardFailing.length
        ? `Failing: ${standardFailing.map(c => c.title).join(", ")}`
        : `${st.passed} of ${st.cases} text checks pass; silence and interruptions are checked by tests on the call loop`,
  });
  const gap = card.skillGap;
  rows.push({
    key: "gap",
    status: !gap ? "pending" : !gap.current ? "fail" : gap.passed ? "pass" : "fail",
    detail: !gap
      ? "The skill-gap check has not been run."
      : !gap.current
        ? "Its scorecard is for older code: run the skill-gap check again."
        : gap.gap === null
          ? "The skill-gap check did not finish: run it again."
          : `Gap ${gap.gap} points (needs ${gap.gapNeeded})`,
  });
  const b = card.budgets;
  rows.push({
    key: "budgets",
    status: !b ? "warn" : b.over.length ? "fail" : b.measured ? "pass" : "warn",
    detail: !b
      ? "Couldn't measure the budgets just now."
      : b.over.length
        ? b.over.join("; ")
        : b.measured
          ? `Within every budget over the last ${b.calls} calls`
          : `${b.calls} of ${b.needed} calls on this version so far: not enough to measure yet`,
  });
  const s = card.signoff;
  rows.push({
    key: "signoff",
    status: s.current ? "pass" : "pending",
    detail: s.current
      ? s.current.by
        ? `Version ${s.current.version} signed off by ${s.current.by.name} on ${formatDate(s.current.createdAt)}`
        : `Version ${s.current.version} signed off on ${formatDate(s.current.createdAt)}`
      : s.latest
        ? `Not signed off. Last signed: version ${s.latest.version}, an earlier story`
        : "Not signed off",
  });
  return rows;
};

/** A measured budget against its limit, in a few words. */
export const budgetValue = (kind: "cost" | "calls", measured: number | null): string => {
  if (measured === null) return "not measured";
  return kind === "cost" ? `${usd(measured, 4)} a minute` : `${measured} a turn`;
};

/** Where it is sent, in a few words. */
export const releaseSummary = (release: RoleplayLabRelease | null): string => {
  if (!release) return "Not sent";
  if (release.status === "withdrawn") return "Withdrawn";
  if (release.status === "converted") return "Turned into a normal roleplay in Studio";
  const hidden = release.organizations.filter(o => o.audience.kind === "hidden").length;
  const where = release.allTenants
    ? "All organizations"
    : `${release.organizations.length} ${release.organizations.length === 1 ? "organization" : "organizations"}`;
  const parts = [where];
  if (hidden) parts.push(`${hidden} still hidden`);
  if (release.debrief === false) parts.push("no debrief");
  return parts.join(" · ");
};

const ACTION_WORDS: Record<RoleplayLabReleaseEvent["action"], string> = {
  released: "Sent",
  withdrawn: "Withdrew it",
  converted: "Turned it into a normal roleplay in Studio",
  organizations_changed: "Changed its organizations",
  audience_changed: "Changed who sees it",
  debrief_changed: "Changed the debrief",
};

/** One history line: what changed, where. */
export const historyLine = (event: RoleplayLabReleaseEvent): string => {
  const detail = event.detail ?? {};
  const parts: string[] = [ACTION_WORDS[event.action] ?? event.action];
  if (event.action === "released" && typeof detail.version === "string") {
    parts[0] = `Sent version ${detail.version}`;
  }
  if (event.action === "debrief_changed" && typeof detail.debrief === "boolean") {
    parts[0] = detail.debrief ? "Turned the debrief on" : "Turned the debrief off";
  }
  if (event.organization) parts.push(`in ${event.organization}`);
  if (event.action === "audience_changed") {
    if (detail.everyone === true) parts.push("→ everyone");
    else if (Array.isArray(detail.groups) && detail.groups.length === 0) parts.push("→ nobody");
    else if (Array.isArray(detail.groups)) parts.push(`→ ${detail.groups.length} group(s)`);
  }
  if (event.action === "organizations_changed" || event.action === "released") {
    if (detail.allTenants === true) parts.push("(all organizations)");
    const added = Array.isArray(detail.added) ? detail.added.length : 0;
    const removed = Array.isArray(detail.removed) ? detail.removed.length : 0;
    if (added || removed) parts.push(`+${added} / −${removed}`);
  }
  return parts.join(" ");
};
