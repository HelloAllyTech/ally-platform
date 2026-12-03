import "@constants";
import React from "react";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { RoadmapItemRow } from "@types";

import { LeadChip, leaderOf } from "../components/LeadChip";

const person = (name: string) => ({ id: 1, name, role: "builder" }) as RoadmapItemRow["lead"];

describe("who leads an idea, on every card", () => {
  it("is the builder once one is assigned, even while someone holds the planning", () => {
    expect(
      leaderOf({ lead: person("Arjun"), planningBy: person("Ravi"), ideaStage: "planned" }),
    ).toEqual({ kind: "builder", name: "Arjun" });
  });

  it("is whoever holds the planning before a builder", () => {
    expect(leaderOf({ planningBy: person("Ravi"), ideaStage: "planning" })).toEqual({
      kind: "planning",
      name: "Ravi",
    });
  });

  it("says nobody leads it while it is still open", () => {
    expect(leaderOf({ ideaStage: "drafted" })).toEqual({ kind: "none" });
    expect(leaderOf({ ideaStage: "building" })).toEqual({ kind: "none" });
  });

  it("says nothing for a finished idea with no builder", () => {
    expect(leaderOf({ ideaStage: "released" })).toBeNull();
    expect(leaderOf({ ideaStage: "not_pursuing" })).toBeNull();
  });

  it("shows it as one clear tag", () => {
    const { rerender } = render(
      <LeadChip row={{ lead: person("Arjun"), ideaStage: "building" }} />,
    );
    expect(screen.getByText("Led by Arjun")).toBeInTheDocument();
    rerender(<LeadChip row={{ planningBy: person("Ravi"), ideaStage: "planning" }} />);
    expect(screen.getByText("Led by Ravi · planning")).toBeInTheDocument();
    rerender(<LeadChip row={{ ideaStage: "drafted" }} />);
    expect(screen.getByText("No lead yet")).toBeInTheDocument();
  });
});
