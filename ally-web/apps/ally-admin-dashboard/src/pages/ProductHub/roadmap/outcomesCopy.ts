import type { HubBetVerdict, HubOutcomeAnswer, HubStopReason } from "@api/productHubRoadmap";

/** 12-25: why work stopped, and whether an accepted proposal solved the problem. */
export const outcomesCopy = {
  stop: {
    title: "Archive",
    ask: "Why is work stopping?",
    reasons: {
      no_time: "Not enough time or people",
      priorities_changed: "Priorities changed",
      solved_another_way: "Solved another way",
      not_right_idea: "Not the right idea",
    } as Record<HubStopReason, string>,
    note: "Note (optional)",
    confirm: "Archive",
    cancel: "Cancel",
  },
  card: {
    kind: "After release",
    merged: "Merged work",
    about: "About",
  },
  bet: {
    title: "The bet",
    verdicts: {
      worked: "Paid off",
      partly: "Partly paid off",
      no: "Didn't pay off",
      cant_tell: "Can't tell",
    } as Record<HubBetVerdict, string>,
    open: "Result to come",
    before: "Before",
    after: "After release",
    goal: "Should get to",
    notMeasured: "Not measured",
    notYet: "Not yet",
    due: (day: string) => `Read on ${day}`,
    otherCauses: "Other things may have moved it too.",
    report: "What its builder said",
    reportAsked: "Its builder is asked for a short report after that.",
    test: {
      yes: "The change won",
      partly: "No clear winner",
      no: "The change lost",
      too_early: "Still running",
    } as Record<HubOutcomeAnswer, string>,
  },
  result: {
    title: "Did it solve the problem?",
    answers: {
      yes: "Yes",
      partly: "Partly",
      no: "No",
      too_early: "Too early to tell",
    } as Record<HubOutcomeAnswer, string>,
    before: "Before",
    after: "After release",
    noFigure: "No figure",
    notYet: "Asked 4 weeks after release.",
    waiting: (date: string | null) =>
      date ? `Asked ${date}. No answer yet.` : "Asked. No answer yet.",
    by: (name: string | null, date: string | null) =>
      [name ?? "Someone", date].filter(Boolean).join(", "),
    otherCauses: "Other things may have changed the figure too.",
  },
};
