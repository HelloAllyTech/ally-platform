import { en } from "@constants";
import type {
  RoadmapIdeaStage,
  RoadmapItemDetail,
  RoadmapItemRow,
  RoadmapPersonRef,
  RoadmapShownStage,
  RoadmapStatusParts,
} from "@types";

/**
 * Every word the Roadmap shows about an idea's state, written from data (§2.2, §4.3). The server
 * sends ids, counts and dates; this file is the one place they become copy, so the row, the reading
 * pane and the full page can never describe the same idea two ways.
 */

const t = () => en.roadmapV2;

/** "3 Nov". Empty for a missing or unparseable date, so a line drops the part instead of lying. */
export const shortDate = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

export const usd = (value: number | null | undefined): string => {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return n >= 100 || Number.isInteger(n) ? `$${Math.round(n)}` : `$${n.toFixed(2)}`;
};

/**
 * The one stage an idea is shown in (US-01): the server's `ideaStage`. Older servers (and a few
 * lighter payloads such as Similar ideas) omit it, so it is derived here from `shownStage` and the
 * status line with the same rule as the server's `ideaStageOf`. This is the ONE place the
 * Roadmap's finer stages become a stage word.
 */
export const ideaStageOf = (item: {
  ideaStage?: RoadmapIdeaStage | null;
  shownStage?: RoadmapShownStage | string | null;
  statusParts?: RoadmapStatusParts | Record<string, unknown> | null;
}): RoadmapIdeaStage => {
  if (item.ideaStage) return item.ideaStage;
  const parts = item.statusParts as RoadmapStatusParts | undefined;
  switch (item.shownStage) {
    case "draft":
      return "rough_idea";
    case "submitted":
      return "drafted";
    case "planning":
      if (parts && parts.stage === "planning") {
        if (parts.externalBuild) return "building";
        if (parts.planClosed || parts.step === "ready") return "planned";
      }
      return "planning";
    case "building":
      return "building";
    case "shipped":
      return "released";
    case "declined":
    case "closed":
      return "not_pursuing";
    default:
      return "planning";
  }
};

/** The stage word for a stage id (US-01). Empty for an unknown value. */
export const stageWord = (stage: RoadmapIdeaStage | string | null | undefined): string =>
  (stage && t().stages[stage]) || "";

/** The stage word for an idea. */
export const ideaStageWord = (item: Parameters<typeof ideaStageOf>[0]): string =>
  stageWord(ideaStageOf(item));

/** Resolve a user id to a display name from the people the server sent. Never "user 4". */
export const nameFor = (
  userId: number | null | undefined,
  people: RoadmapPersonRef[] | undefined,
  fallback?: RoadmapPersonRef,
): string | null => {
  if (userId == null) return fallback?.name ?? null;
  const person = (Array.isArray(people) ? people : []).find(p => p.id === userId);
  if (person) return person.name;
  if (fallback && fallback.id === userId) return fallback.name;
  return null;
};

const isParts = (parts: unknown): parts is RoadmapStatusParts =>
  !!parts && typeof parts === "object" && typeof (parts as { stage?: unknown }).stage === "string";

const num = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

/**
 * The status line under the tracker (§2.2's examples). `viewerIsAuthor` decides whether a decline
 * shows its reason: only the author and Owners ever receive `declineReason`, so its presence is
 * enough, but the flag keeps a cached copy from leaking it into a shared surface.
 */
export const statusLine = (
  item: Pick<RoadmapItemRow, "statusParts" | "lead" | "votes" | "shownStage"> &
    Partial<Pick<RoadmapItemDetail, "people" | "declineReason">>,
  /** Leave out "X builds it" where the builder is already named beside it (the idea header). */
  options: { omitLead?: boolean } = {},
): string => {
  const s = t().status;
  const parts = item.statusParts;
  if (!isParts(parts)) return ideaStageWord(item);
  const people = item.people;
  const join = (...bits: (string | null | undefined | false)[]) =>
    bits.filter((b): b is string => typeof b === "string" && b.length > 0).join(" · ");

  switch (parts.stage) {
    case "draft":
      return s.checks(num(parts.checksMet), num(parts.checksTotal) || 5);
    case "submitted": {
      const since = shortDate(parts.since);
      return join(since ? s.waitingForReview(since) : s.submittedNoDate, s.votes(num(parts.votes)));
    }
    case "accepted": {
      if (parts.needsLead || parts.leadUserId == null) return s.needsLead;
      const lead = nameFor(parts.leadUserId, people, item.lead);
      return join(lead && !options.omitLead ? s.leads(lead) : null, s.planningNotStarted);
    }
    case "planning": {
      const mode = parts.buildMode ? s.buildMode[parts.buildMode] : null;
      // P4 moves "Brief sent to Claude Code … waiting for a PR" here, before any PR exists.
      if (parts.externalBuild) {
        const by = nameFor(parts.externalBuild.byUserId, people);
        return by ? s.briefSentBy(by) : s.briefSent;
      }
      // No builder yet: the Owner is planning it, or has closed the plan and assigns one next.
      if (parts.leadUserId == null) {
        if (parts.planClosed) return s.planClosed;
        return join(
          s.planning,
          parts.prdPercent != null ? s.prd(Math.round(num(parts.prdPercent))) : null,
          num(parts.openQuestions) > 0 ? s.questions(num(parts.openQuestions)) : null,
        );
      }
      const lead = nameFor(parts.leadUserId, people, item.lead);
      if (parts.step === "ready")
        return join(s.readyToBuild, lead && !options.omitLead ? s.leads(lead) : null, mode);
      if (parts.step === "design" || parts.designAwaitingApproval) {
        return join(
          parts.designAwaitingApproval ? s.designWaiting : s.designDrafting,
          lead && !options.omitLead ? s.leads(lead) : null,
        );
      }
      return join(
        lead && !options.omitLead ? s.leads(lead) : null,
        mode,
        parts.prdPercent != null ? s.prd(Math.round(num(parts.prdPercent))) : null,
        num(parts.openQuestions) > 0 ? s.questions(num(parts.openQuestions)) : null,
      );
    }
    case "building": {
      if (parts.heldReason) return s.held(parts.heldReason);
      // Released is a person's click: live work only prompts the builder.
      if (parts.workLive) return s.workLive;
      if (parts.waitingForPr) {
        const by = parts.externalBuild ? nameFor(parts.externalBuild.byUserId, people) : null;
        return by ? s.briefSentBy(by) : s.briefSent;
      }
      if (parts.releasing) return s.merged;
      const repos = Array.isArray(parts.repos) ? parts.repos : [];
      const prs = Array.isArray(parts.openPrs) ? parts.openPrs : [];
      const pr = prs[0];
      return join(
        repos.length ? s.building(repos.join(" + ")) : s.buildingHere,
        // An unknown CI state says nothing worth reading; the PR number alone still helps.
        pr ? (s.ciWords[pr.ci] ? s.pr(pr.number, s.ciWords[pr.ci]) : s.prOnly(pr.number)) : null,
      );
    }
    case "shipped": {
      if (
        parts.outcome &&
        parts.outcome.hitTarget !== null &&
        parts.outcome.hitTarget !== undefined
      ) {
        return parts.outcome.hitTarget ? s.hitTarget : s.missedTarget;
      }
      const live = shortDate(parts.liveSince);
      const review = shortDate(parts.outcomeReviewAt);
      return join(
        live ? s.liveSince(live) : s.shippedNoDate,
        review ? s.outcomeReview(review) : null,
      );
    }
    case "declined": {
      if (item.declineReason) {
        const by = nameFor(parts.byUserId, people);
        return by ? s.declinedBy(by, item.declineReason) : `${s.declined}: ${item.declineReason}`;
      }
      return s.declined;
    }
    case "closed":
      return parts.reason === "not_pursuing" ? s.notPursuing : s.archived;
    default:
      return ideaStageWord(item);
  }
};

/** "Ravi (author)" / "Ana (Builder)". */
export const personLabel = (person: RoadmapPersonRef): string => {
  const p = t().people;
  const tag = (person.relation && p.relations[person.relation]) || p.roles[person.role] || "";
  return tag ? `${person.name} (${tag})` : person.name;
};
