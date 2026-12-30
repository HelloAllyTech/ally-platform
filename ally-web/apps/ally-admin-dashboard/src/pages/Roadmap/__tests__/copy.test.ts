import { en } from "@constants";
import { describe, expect, it } from "vitest";

import type { RoadmapIdeaStage, RoadmapItemRow, RoadmapPersonRef } from "@types";

import {
  panelTabForStage,
  personLabel,
  quietLine,
  ideaStageOf,
  statusLine,
  timelineAnchors,
  timelineLabel,
  whyHereLine,
} from "../../Opportunity/utils/copy";
import { stageStrip, stripStageOf } from "../utils/stageStrip";

const ravi: RoadmapPersonRef = { id: 1, name: "Ravi", role: "idea", relation: "author" };
const priya: RoadmapPersonRef = { id: 2, name: "Priya", role: "builder", relation: "lead" };

const row = (overrides: Partial<RoadmapItemRow>): RoadmapItemRow => ({
  id: "uuid-1",
  code: "OPP-1",
  title: "Streak",
  shownStage: "submitted",
  stage: "backlog",
  statusParts: { stage: "submitted", since: "2026-11-03T10:00:00Z", votes: 6 },
  author: ravi,
  votes: 6,
  votedByMe: false,
  unread: false,
  updatedAt: "2026-11-03T10:00:00Z",
  stageSince: "2026-11-03T10:00:00Z",
  ...overrides,
});

describe("statusLine", () => {
  it("says how long a submitted idea has waited, with its votes", () => {
    expect(statusLine(row({}))).toBe("Waiting for review since 3 Nov · ▲6");
  });

  it("names the lead by name, never by id", () => {
    expect(
      statusLine(
        row({
          shownStage: "accepted",
          statusParts: { stage: "accepted", leadUserId: 2, needsLead: false, votes: 1 },
          lead: priya,
        }),
      ),
    ).toBe("Priya builds it · planning not started");
    expect(
      statusLine(
        row({
          shownStage: "accepted",
          statusParts: { stage: "accepted", leadUserId: null, needsLead: true, votes: 1 },
        }),
      ),
    ).toBe("Waiting for planning to start");
  });

  it("covers planning's three steps", () => {
    const planning = (step: "prd" | "design" | "ready", designAwaitingApproval = false) =>
      statusLine(
        row({
          shownStage: "planning",
          statusParts: {
            stage: "planning",
            step,
            leadUserId: 2,
            prdPercent: 70,
            openQuestions: 2,
            designAwaitingApproval,
          },
        }),
      );
    expect(planning("prd")).toBe("PRD 70% · 2 questions");
    expect(planning("design", true)).toBe("Design waiting for approval");
    expect(planning("ready")).toBe("Planned");
    expect(
      statusLine({
        ...row({ shownStage: "planning" }),
        people: [priya],
        statusParts: {
          stage: "planning",
          step: "ready",
          leadUserId: 2,
          prdPercent: 100,
          openQuestions: 0,
          designAwaitingApproval: false,
          externalBuild: { byUserId: 2, at: "2026-11-10" },
        },
      }),
    ).toBe("Brief sent to Claude Code by Priya · waiting for a PR");
  });

  it("says a brief was sent until a PR exists, and names a held release", () => {
    const building = (overrides: Record<string, unknown>) =>
      statusLine({
        ...row({ shownStage: "building" }),
        people: [ravi, priya],
        statusParts: {
          stage: "building",
          where: "here",
          leadUserId: 2,
          externalBuild: null,
          repos: ["ally-be", "admin"],
          openPrs: [{ number: 412, ci: "passing" }],
          mergedPrs: 0,
          waitingForPr: false,
          releasing: false,
          heldReason: null,
          ...overrides,
        },
      });
    expect(building({})).toBe("Building ally-be + admin · PR #412 CI passing");
    expect(building({ waitingForPr: true, externalBuild: { byUserId: 2, at: "2026-11-10" } })).toBe(
      "Brief sent to Claude Code by Priya · waiting for a PR",
    );
    expect(building({ heldReason: "touches a migration" })).toBe("Held: touches a migration");
    expect(building({ releasing: true })).toBe("Merged · releasing");
  });

  it("shows a decline reason only when the server sent one", () => {
    const declined = row({
      shownStage: "declined",
      statusParts: { stage: "declined", byUserId: 9, at: null },
    });
    expect(statusLine(declined)).toBe("Not pursuing");
    expect(
      statusLine({
        ...declined,
        declineReason: "overlaps OPP-212",
        people: [{ id: 9, name: "Sandeep", role: "owner" }],
      }),
    ).toBe("Not pursuing (Sandeep): overlaps OPP-212");
  });

  it("falls back to the stage word for status parts it doesn't know", () => {
    expect(statusLine(row({ shownStage: "shipped", statusParts: { odd: true } }))).toBe("Released");
  });
});

describe("whyHereLine", () => {
  it("words every hand-off and alert in Needs you (US-40)", () => {
    expect(whyHereLine({ kind: "decision", decision: "pickBuilder" })).toBe(
      "Plan is ready, pick a builder",
    );
    expect(whyHereLine({ kind: "decision", decision: "startWork" })).toBe(
      "Plan is ready. Start building",
    );
    for (const decision of ["startPlanning", "continuePlanning", "recordOutcome"] as const) {
      expect(whyHereLine({ kind: "decision", decision })).not.toBe("");
    }
    expect(whyHereLine({ kind: "alert", alert: "workStopped" })).toBe(
      "Not pursuing now. Your work on it stopped",
    );
    expect(
      whyHereLine({
        kind: "alert",
        alert: "planTakenOver",
        by: { id: 7, name: "Asha", role: "owner" },
      }),
    ).toBe("Asha took over your plan");
    expect(whyHereLine({ kind: "alert", alert: "planTakenOver" })).toBe(
      "An Owner took over your plan",
    );
    expect(whyHereLine({ kind: "alert", alert: "agentStopped" })).not.toBe("");
    // A newer server's alert this build does not know shows nothing.
    expect(whyHereLine({ kind: "alert", alert: "nope" as never })).toBe("");
  });

  const now = new Date("2026-11-09T10:00:00Z").getTime();
  it("writes each reason", () => {
    expect(
      whyHereLine({
        kind: "agentQuestion",
        phase: "plan",
        questionPreview: "which learners first?",
      }),
    ).toBe("Plan agent asks: which learners first?");
    expect(whyHereLine({ kind: "mention", by: { id: 3, name: "Ana", role: "builder" } })).toBe(
      "Ana asked you",
    );
    expect(whyHereLine({ kind: "awaitingReview", since: "2026-11-03T10:00:00Z" }, now)).toBe(
      "Waiting 6 days for review",
    );
    expect(whyHereLine({ kind: "reassign", idleDays: 14 })).toBe(
      "Builder idle 14 days · Reassign?",
    );
    expect(whyHereLine({ kind: "decision", decision: "merge" })).toBe("Ready for you to merge");
    expect(whyHereLine(undefined)).toBe("");
  });
});

describe("stageStrip: the card's stages are the hand-set stages", () => {
  it("is Draft, then To build, Building, Released, then the two endings", () => {
    const steps = stageStrip("planned");
    expect(steps.map(s => s.label)).toEqual([
      "Draft",
      "To build",
      "Building",
      "Released",
      "Not pursuing",
      "Archived",
    ]);
    expect(steps.map(s => s.state)).toEqual(["done", "current", "todo", "todo", "todo", "todo"]);
    expect(steps.map(s => s.exit)).toEqual([false, false, false, false, true, true]);
  });
  it("puts Drafted, Planning and Planned all under To build", () => {
    ["drafted", "planning", "planned"].forEach(stage =>
      expect(stripStageOf(stage as RoadmapIdeaStage)).toBe("todo"),
    );
  });
  it("marks the road behind a building card done, and nothing done once it has ended", () => {
    expect(stageStrip("building").map(s => s.state)).toEqual([
      "done",
      "done",
      "current",
      "todo",
      "todo",
      "todo",
    ]);
    expect(stageStrip("not_pursuing").map(s => s.state)).toEqual([
      "todo",
      "todo",
      "todo",
      "todo",
      "current",
      "todo",
    ]);
  });
  it("starts a rough idea at Draft", () => {
    expect(stageStrip("rough_idea")[0]).toMatchObject({ label: "Draft", state: "current" });
  });
});

describe("ideaStageOf (US-01): the one stage, from the server or derived the same way", () => {
  it("prefers the server's ideaStage", () => {
    expect(ideaStageOf({ ideaStage: "planned", shownStage: "planning" })).toBe("planned");
  });
  it("derives it from the finer stage and the status line when the server sent none", () => {
    expect(ideaStageOf({ shownStage: "draft" })).toBe("rough_idea");
    expect(ideaStageOf({ shownStage: "submitted" })).toBe("drafted");
    expect(ideaStageOf({ shownStage: "accepted" })).toBe("planning");
    expect(
      ideaStageOf({
        shownStage: "planning",
        statusParts: {
          stage: "planning",
          step: "prd",
          leadUserId: null,
          prdPercent: 40,
          openQuestions: 0,
          designAwaitingApproval: false,
          externalBuild: null,
          planClosed: { byUserId: 1, at: "x" },
          buildMode: null,
        },
      }),
    ).toBe("planned");
    expect(ideaStageOf({ shownStage: "building" })).toBe("building");
    expect(ideaStageOf({ shownStage: "shipped" })).toBe("released");
    expect(ideaStageOf({ shownStage: "declined" })).toBe("not_pursuing");
    expect(ideaStageOf({ shownStage: "closed" })).toBe("not_pursuing");
  });
});

describe("people and quiet line", () => {
  it("labels people with their relation or role", () => {
    expect(personLabel(ravi)).toBe("Ravi (submitter)");
    expect(personLabel({ id: 3, name: "Ana", role: "builder" })).toBe("Ana (Builder)");
  });
  it("says who decides instead of greying out a button", () => {
    expect(quietLine({ shownStage: "planning", lead: priya })).toBe(
      "Priya builds this idea and marks it released when it ships.",
    );
    expect(quietLine({ shownStage: "submitted" })).toMatch(/Owner expands/);
    expect(quietLine({ shownStage: "planning" })).toMatch(/An Owner is planning/);
    expect(
      quietLine({
        shownStage: "planning",
        statusParts: {
          stage: "planning",
          step: "prd",
          leadUserId: null,
          prdPercent: 40,
          openQuestions: 0,
          designAwaitingApproval: false,
          planClosed: { byUserId: 1, at: "2026-11-18T10:00:00Z" },
        },
      }),
    ).toMatch(/assigns a builder next/);
  });
  it("opens the side panel on the tab matching the stage", () => {
    expect(panelTabForStage("submitted")).toBe("summary");
    expect(panelTabForStage("building")).toBe("build");
    expect(panelTabForStage("shipped")).toBe("ship");
  });
});

describe("lifecycle 2026-11-18: status line and timeline", () => {
  const planning = (over: Record<string, unknown>) =>
    row({
      shownStage: "planning",
      statusParts: {
        stage: "planning",
        step: "prd",
        leadUserId: null,
        prdPercent: 40,
        openQuestions: 0,
        designAwaitingApproval: false,
        ...over,
      },
    });

  it("says an Owner is planning it, then that it needs a builder once the plan is closed", () => {
    expect(statusLine(planning({}))).toBe("Being planned · PRD 40%");
    expect(statusLine(planning({ planClosed: { byUserId: 1, at: "x" } }))).toBe(
      "Plan is ready · needs a builder",
    );
  });

  it("names the builder and how it is built once one is assigned", () => {
    expect(statusLine({ ...planning({ leadUserId: 2, buildMode: "outside" }), lead: priya })).toBe(
      "Priya builds it · Outside Builder · PRD 40%",
    );
  });

  it("prompts, never claims, Released when the work is live", () => {
    expect(
      statusLine(
        row({
          shownStage: "building",
          statusParts: {
            stage: "building",
            where: "here",
            leadUserId: 2,
            externalBuild: null,
            repos: [],
            openPrs: [],
            mergedPrs: 1,
            waitingForPr: false,
            releasing: false,
            heldReason: null,
            workLive: true,
          },
        }),
      ),
    ).toBe("Live in production · waiting to be marked released");
  });

  it("words every milestone, and skips a kind it doesn't know", () => {
    const owner = { id: 1, name: "Sandeep", role: "owner" as const };
    expect(
      timelineLabel({
        at: "x",
        kind: "lead_assigned",
        actor: owner,
        detail: { from: null, to: priya },
      }),
    ).toBe("Sandeep assigned Priya to build it");
    expect(
      timelineLabel({
        at: "x",
        kind: "lead_assigned",
        actor: owner,
        detail: { from: ravi, to: priya },
      }),
    ).toBe("Sandeep handed it from Ravi to Priya");
    expect(timelineLabel({ at: "x", kind: "plan_closed", actor: owner })).toBe(
      "Sandeep said Plan is ready: Planned",
    );
    expect(
      timelineLabel({
        at: "x",
        kind: "build_mode_set",
        actor: priya,
        detail: { from: null, to: "builder_agent" },
      }),
    ).toBe("Priya: built with Builder agent");
    expect(timelineLabel({ at: "x", kind: "marked_released", actor: priya })).toBe(
      "Priya marked it Released",
    );
    expect(timelineLabel({ at: "x", kind: "unheard_of" as never, actor: priya })).toBeNull();
    // US-19: an undo has its own label, never "Accepted by".
    expect(
      timelineLabel({
        at: "x",
        kind: "reviewed",
        actor: priya,
        detail: { decision: "undo", to: "pending" },
      }),
    ).toBe(en.roadmapV2.idea.timeline.undone(priya.name));
  });

  it("places each milestone before the first message at or after it, the rest at the end", () => {
    const feed = [{ id: "m1" }, { id: "m2" }];
    const at: Record<string, string> = {
      m1: "2026-11-02T00:00:00Z",
      m2: "2026-11-05T00:00:00Z",
    };
    const anchors = timelineAnchors(
      [
        { at: "2026-11-01T00:00:00Z", kind: "submitted", actor: null },
        { at: "2026-11-03T00:00:00Z", kind: "plan_closed", actor: null },
        { at: "2026-11-09T00:00:00Z", kind: "marked_released", actor: null },
      ],
      feed,
      id => at[id],
    );
    expect(anchors.get("m1")?.map(e => e.kind)).toEqual(["submitted"]);
    expect(anchors.get("m2")?.map(e => e.kind)).toEqual(["plan_closed"]);
    expect(anchors.get(null)?.map(e => e.kind)).toEqual(["marked_released"]);
  });

  it("US-29: names an Owner taking the builder off an idea", () => {
    expect(
      timelineLabel({
        at: "x",
        kind: "lead_assigned",
        actor: { id: 1, name: "Sandeep", role: "owner" },
        detail: { from: { id: 2, name: "Ravi", role: "builder" }, to: null, removed: true },
      } as never),
    ).toBe(en.roadmapV2.idea.timeline.builderRemoved("Sandeep", "Ravi"));
  });
});

describe("review toasts and copy use the stage word, not Declined", () => {
  const copy = en.roadmapV2.review;

  it("says the idea moved to Not pursuing", () => {
    expect(copy.declined("OPP-0527")).toBe("Moved IDEA-0527 to Not pursuing.");
    expect(copy.batchDone(1, "decline")).toBe("Moved 1 idea to Not pursuing.");
    expect(copy.batchDone(3, "decline")).toBe("Moved 3 ideas to Not pursuing.");
    expect(copy.batchDone(2, "accept")).toBe("Assigned 2 ideas.");
  });

  it("tells the decliner who sees the reason: the author, the builder and watchers", () => {
    expect(copy.declineIntro).toMatch(/author, the builder and anyone watching/);
    expect(copy.declineIntro).not.toMatch(/^Only the author/);
  });

  it("calls the drafts landing Drafts", () => {
    expect(en.roadmapV2Tools.moved.landed.drafts).toBe("Drafts");
  });
});

describe("people choose between pairs on Prioritize; they do not vote on cards (2026-12-04)", () => {
  const sentences = (group: object): string[] =>
    Object.values(group).filter((value): value is string => typeof value === "string");

  it("the rank and score tooltips name the Prioritize picks and the four other things that rank an idea", () => {
    for (const text of [en.roadmapV2.row.rankHelp(3), en.roadmapV2.card.scoreHelp]) {
      expect(text).toMatch(/Prioritize/);
      expect(text).toMatch(/votes/);
      expect(text).toMatch(/backed/);
      expect(text).toMatch(/effort/);
      expect(text).toMatch(/goals/);
    }
  });

  it("a queue row, the Prioritize page and the User Interviews intro never tell anyone to vote", () => {
    const texts = [
      ...sentences(en.roadmapV2.row),
      ...sentences(en.roadmapVoting),
      en.roadmapV2.row.rankHelp(1),
      en.roadmapV2Tools.interviews.intro,
    ];
    for (const text of texts) expect(text).not.toMatch(/\bvot(e|ed|ing)\b/i);
  });

  it("an empty Prioritize says what a pair needs, in the stage words", () => {
    expect(en.roadmapVoting.empty).toMatch(/Prioritize needs at least two ideas/);
    expect(en.roadmapVoting.empty).not.toMatch(/vote/i);
  });

  it("the User Interviews intro points at what people choose on Prioritize", () => {
    expect(en.roadmapV2Tools.interviews.intro).toMatch(/Prioritize/);
    expect(en.roadmapV2Tools.interviews.intro).not.toMatch(/Votes say what/);
  });

  it("'Why it ranks here' says the votes are already on the idea, and that Prioritize picks count too", () => {
    expect(en.roadmapIdeaToPlan.whyRanks.votes(1, 1)).toBe("1 vote already on it, from 1 person");
    expect(en.roadmapIdeaToPlan.whyRanks.picksNote).toBe(
      "Also counts what people choose on Prioritize.",
    );
  });
});
