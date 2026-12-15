import { describe, expect, it } from "vitest";

import { checkViewEntries } from "../roadmap/Prd";

const ev = (text: string) => ({ text, counts: true, grade: "strong" });
const check = (key: string, label: string, texts: string[]) => ({
  key,
  label,
  evidence: texts.map(ev),
});

describe("How it was decided: each answer once (12-14)", () => {
  it("points a check back to an earlier answer once, however many quotes repeat it", () => {
    const said = "Trainers can't see which learners haven't started this week's roleplays.";
    const prd = {
      sections: [
        {
          pieceKey: "opportunity_case",
          sections: [
            check("pain_or_gain", "Names a real pain or a real gain", [said]),
            check("goal_before_solution", "Leads with the goal, not the build", [said, said]),
          ],
        },
      ],
    };
    const out = checkViewEntries(prd as never);
    expect(out.get("opportunity_case:pain_or_gain:0")).toEqual({ skip: false, sameAs: null });
    // Headed the way a reader names it, and said once.
    expect(out.get("opportunity_case:goal_before_solution:0")).toEqual({
      skip: false,
      sameAs: "The problem",
    });
    expect(out.get("opportunity_case:goal_before_solution:1")?.skip).toBe(true);
  });
});
