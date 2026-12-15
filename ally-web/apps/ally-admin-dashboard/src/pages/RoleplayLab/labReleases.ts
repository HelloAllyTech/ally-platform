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
  if (gate.ok) return { label: `Tests pass (${gate.passed}/${gate.cases})`, type: "green" };
  switch (gate.state) {
    case "failing":
      return {
        label: gate.failingSafety.length ? "Safety test failing" : "Tests failing",
        type: "red",
      };
    case "stale":
      return { label: "Tests out of date", type: "purple" };
    case "missing":
      return { label: "Not in the worker", type: "red" };
    default:
      return { label: "Tests not run", type: "warm-gray" };
  }
};

/** Where it is sent, in a few words. */
export const releaseSummary = (release: RoleplayLabRelease | null): string => {
  if (!release) return "Not sent";
  if (release.status === "withdrawn") return "Withdrawn";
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
