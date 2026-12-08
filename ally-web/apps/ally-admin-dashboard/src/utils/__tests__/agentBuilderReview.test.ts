import { describe, expect, it } from "vitest";

import {
  reviewCodeFixes,
  reviewRewrites,
  reviewSummary,
  reviewedRoleplay,
  withoutCodeFixed,
} from "../agentBuilderReview";

describe("agentBuilderReview (Roleplay Pilot phase 3)", () => {
  it("reads the roleplay from the form for the reviewers", () => {
    const roleplay = reviewedRoleplay({
      title: "Arjun",
      prompt: "You are Arjun.",
      name: "Arjun",
      behaviorInstructions: [
        { category: "SHOULD_DO", score: 10, behaviors: [{ id: "b", name: "Asks directly" }] },
      ],
      triggerWarningIds: [{ id: "tw-1", name: "Suicidal ideation" }, "tw-2"],
      optGuardrails: false,
    });
    expect(roleplay).toMatchObject({
      title: "Arjun",
      roleInstruction: "You are Arjun.",
      persona: { name: "Arjun" },
      scoring: [{ name: "Asks directly", category: "SHOULD_DO", score: 10 }],
      triggerWarningIds: ["tw-1", "tw-2"],
      guardrailsOn: false,
    });
  });

  it("adds only the missing trigger warnings, and turns guardrails on when flagged", () => {
    const fixes = reviewCodeFixes(
      {
        problems: [
          { reviewer: "safety", severity: "blocking", field: "guardrails", problem: "off" },
        ],
        triggerWarnings: [
          { id: "tw-1", name: "Suicidal ideation" },
          { id: "tw-2", name: "Self-harm" },
        ],
        incomplete: false,
      },
      { triggerWarningIds: [{ id: "tw-1", name: "Suicidal ideation" }], optGuardrails: false },
    );
    expect(fixes).toEqual([
      {
        key: "triggerWarningIds",
        value: [
          { id: "tw-1", name: "Suicidal ideation" },
          { id: "tw-2", name: "Self-harm" },
        ],
        label: "1 trigger warning added",
      },
      { key: "optGuardrails", value: true, label: "guardrails turned on" },
    ]);
  });

  it("rewrites only text fields this build wrote, grouping notes per field", () => {
    const rewrites = reviewRewrites(
      [
        {
          reviewer: "consistency",
          severity: "warning",
          field: "backstory",
          problem: "A",
          fix: "a",
        },
        { reviewer: "safety", severity: "blocking", field: "backstory", problem: "B" },
        { reviewer: "consistency", severity: "warning", field: "states", problem: "C" },
        { reviewer: "consistency", severity: "warning", field: "title", problem: "D" },
        {
          reviewer: "consistency",
          severity: "warning",
          field: "knowledge_sources",
          problem: "The shed contradicts the backstory",
        },
      ],
      new Set(["backstory", "states", "knowledge_sources"]),
    );
    expect([...rewrites]).toEqual([
      ["backstory", ["A (fix: a)", "B"]],
      ["knowledge_sources", ["The shed contradicts the backstory"]],
    ]);
  });

  it("drops the problems code fixes, and sums up what is left", () => {
    const review = withoutCodeFixed({
      problems: [
        { reviewer: "safety", severity: "blocking", field: "trigger_warnings", problem: "x" },
        { reviewer: "safety", severity: "blocking", field: "scoring", problem: "y" },
      ],
      triggerWarnings: [],
      incomplete: false,
    });
    expect(review.problems.map(p => p.field)).toEqual(["scoring"]);
    expect(reviewSummary(review, { rewritten: 0, inCode: ["1 trigger warning added"] })).toBe(
      "Consistency and safety review: 1 trigger warning added, 1 problem left (1 blocking publish)",
    );
  });
});
