import type { HubOutcomeAnswer, HubStopReason } from "@api/productHubRoadmap";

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
    about: "About",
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
