import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

import type { TemplateCatalogue } from "@types";

import { hasOwnIcon } from "../CardIcon";
import { GROUPS, SCRATCH } from "../groups";
import { Actions } from "../parts";
import { ReadingLine } from "../ReadingLine";
import { STATIC_TILES } from "../staticTiles";
import { StartGrid } from "../StartGrid";
import { groupOf, iconOf, matches, startTemplates, templateById, tileOf } from "../startList";

/** UX3 Part 2: the new onboarding's pieces. */
const card = (id: string, name = id, one_liner = "") =>
  ({ id, name, one_liner, setup: [] }) as never;
const catalogue = {
  suggested: null,
  groups: [
    {
      id: "organisations",
      name: "",
      templates: [
        card("zz_new", "A brand new template"),
        card("services"),
        card("helpline"),
        card("workshops"),
      ],
    },
    {
      id: "businesses",
      name: "",
      // The built-in business templates are gone (Dec 2026); staff can still make one.
      templates: [card("dental", "Dental clinic"), card("helpline")],
    },
    { id: "care_teams", name: "", templates: [card("care_team")] },
  ],
} as unknown as TemplateCatalogue;

describe("startTemplates", () => {
  it("is every template the account has, except the care-team assistant", () => {
    const ids = startTemplates(catalogue).map(t => t.id);
    expect(ids).toContain("zz_new");
    expect(ids).toContain("dental");
    expect(ids).not.toContain("care_team");
  });

  it("keeps the curated order, then anything new as listed", () => {
    expect(startTemplates(catalogue).map(t => t.id)).toEqual([
      "helpline",
      "services",
      "workshops",
      "zz_new",
      "dental",
    ]);
  });

  it("lists a template once, and copes with no catalogue", () => {
    const twice = {
      suggested: null,
      groups: [
        { id: "organisations", name: "", templates: [card("helpline")] },
        { id: "businesses", name: "", templates: [card("helpline")] },
      ],
    } as unknown as TemplateCatalogue;
    expect(startTemplates(twice)).toHaveLength(1);
    expect(startTemplates(undefined)).toEqual([]);
  });

  it("finds a template by id in the whole catalogue, the care-team one too", () => {
    expect(templateById(catalogue, "dental")?.name).toBe("Dental clinic");
    expect(templateById(catalogue, "care_team")).not.toBeNull();
    // A setup begun on a template that was since deleted finds nothing, and goes back to step 1.
    expect(templateById(catalogue, "clinic")).toBeNull();
    expect(templateById(catalogue, "nope")).toBeNull();
    expect(templateById(catalogue, null)).toBeNull();
  });

  it("saves the curated group a template sits in, or 'more'; the icon follows", () => {
    expect(groupOf("helpline")).toBe("support");
    expect(groupOf("workshops")).toBe("services");
    expect(groupOf("partners")).toBe("supporters");
    expect(groupOf("training")).toBe("team");
    expect(groupOf("ssi_values")).toBe("support");
    expect(groupOf("zz_new")).toBe("more");
    expect(iconOf("helpline")).toBe("helpline");
    expect(iconOf("zz_new")).toBe("template");
  });

  it("gives every landing-page template its own icon", () => {
    for (const t of STATIC_TILES) expect(iconOf(t.id)).toBe(t.id);
    expect(hasOwnIcon(SCRATCH)).toBe(true);
  });

  it("SS1 S12: a template the catalogue puts in Self-help sessions is saved and drawn as one", () => {
    expect(groupOf("ssi_values", "sessions")).toBe("sessions");
    expect(groupOf("ssi_loneliness", "sessions")).toBe("sessions");
    // A template with an icon of its own keeps it; one without wears the sessions group's.
    expect(iconOf("ssi_values", "sessions")).toBe("ssi_values");
    expect(iconOf("ssi_loneliness", "sessions")).toBe("sessions");
    // Off, the catalogue says organisations, and nothing changes.
    expect(groupOf("ssi_values", "organisations")).toBe("support");
    expect(iconOf("ssi_values", "organisations")).toBe("ssi_values");
    expect(groupOf("helpline", "organisations")).toBe("support");
    const tile = tileOf({
      id: "ssi_values",
      name: "Values",
      one_liner: "x",
      group: "sessions",
    } as never);
    expect(tile.group).toBe("sessions");
  });

  it("SS1 S12: Loneliness comes straight after the other single sessions", () => {
    const card = (id: string, group = "sessions") => ({ id, name: id, one_liner: "", group });
    const ordered = startTemplates({
      suggested: null,
      groups: [
        { id: "organisations", name: "", templates: [card("helpline", "organisations")] },
        {
          id: "sessions",
          name: "",
          templates: [card("ssi_loneliness"), card("ssi_reaching_out"), card("ssi_small_steps")],
        },
      ],
    } as never).map(t => t.id);
    expect(ordered).toEqual(["helpline", "ssi_small_steps", "ssi_reaching_out", "ssi_loneliness"]);
  });

  it("search wants every word, in the name or the line", () => {
    const tile = { id: "x", name: "Peer support groups", line: "Find a group that fits." };
    expect(matches(tile, "")).toBe(true);
    expect(matches(tile, "peer group")).toBe(true);
    expect(matches(tile, "FITS")).toBe(true);
    expect(matches(tile, "peer salon")).toBe(false);
  });
});

describe("the landing page's tiles", () => {
  it("cover every curated template, so the landing page matches step 1", () => {
    const ids = STATIC_TILES.map(t => t.id);
    for (const g of GROUPS) for (const id of g.templates) expect(ids).toContain(id);
  });

  it("are live templates only, each once, with words", () => {
    const ids = STATIC_TILES.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Deleted in Dec 2026.
    for (const gone of ["practice", "handbook", "languages", "clinic", "salon", "support"]) {
      expect(ids).not.toContain(gone);
    }
    expect(ids).not.toContain(SCRATCH);
    for (const t of STATIC_TILES) {
      expect(t.name).not.toBe("");
      expect(t.line).not.toBe("");
    }
  });
});

describe("StartGrid", () => {
  const tiles = Array.from({ length: 20 }, (_, i) => ({
    id: `t${i}`,
    name: i === 15 ? "Peer support groups" : `Template ${i}`,
    line: "Does something useful.",
  }));
  const grid = (chosen: string | null = null, onChoose = vi.fn()) =>
    render(<StartGrid tiles={tiles} chosen={chosen} onChoose={onChoose} />);

  it("shows Start from scratch first, then eight templates, with how many are left", () => {
    grid();
    const buttons = screen.getAllByRole("button", { pressed: false });
    expect(buttons[0]).toHaveAttribute("data-testid", "flow-scratch");
    expect(screen.getAllByTestId(/^flow-template-t/)).toHaveLength(8);
    expect(screen.getByTestId("flow-more")).toHaveTextContent("Show more (12 left)");
  });

  it("Show more adds eight at a time, and goes when there is nothing left", () => {
    grid();
    fireEvent.click(screen.getByTestId("flow-more"));
    expect(screen.getAllByTestId(/^flow-template-t/)).toHaveLength(16);
    fireEvent.click(screen.getByTestId("flow-more"));
    expect(screen.getAllByTestId(/^flow-template-t/)).toHaveLength(20);
    expect(screen.queryByTestId("flow-more")).toBeNull();
  });

  it("search narrows the whole list, not just what is on screen", () => {
    grid();
    fireEvent.change(screen.getByTestId("flow-search"), { target: { value: "peer" } });
    expect(screen.getAllByTestId(/^flow-template-t/)).toHaveLength(1);
    expect(screen.getByTestId("flow-template-t15")).toBeInTheDocument();
    expect(screen.queryByTestId("flow-scratch")).toBeNull();
    expect(screen.queryByTestId("flow-more")).toBeNull();
  });

  it("says so when nothing matches, and clearing the search brings it all back", () => {
    grid();
    fireEvent.change(screen.getByTestId("flow-search"), { target: { value: "zzzz" } });
    expect(screen.getByTestId("flow-none")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("flow-search"), { target: { value: "" } });
    expect(screen.queryByTestId("flow-none")).toBeNull();
    expect(screen.getByTestId("flow-scratch")).toBeInTheDocument();
    expect(screen.getAllByTestId(/^flow-template-t/)).toHaveLength(8);
  });

  it("a tile picked further down is on screen, and marked", () => {
    grid("t15");
    expect(screen.getByTestId("flow-template-t15")).toHaveAttribute("aria-pressed", "true");
  });

  it("clicking a tile, or Start from scratch, says which", () => {
    const onChoose = vi.fn();
    grid(null, onChoose);
    fireEvent.click(screen.getByTestId("flow-template-t2"));
    fireEvent.click(screen.getByTestId("flow-scratch"));
    expect(onChoose.mock.calls).toEqual([["t2"], [SCRATCH]]);
  });

  it("tileOf reads a catalogue card", () => {
    expect(tileOf(card("a", "Name", "Line"))).toEqual({ id: "a", name: "Name", line: "Line" });
  });
});

describe("ReadingLine", () => {
  it("reads, then says it's finding the facts, never 'Done · 0 facts'", () => {
    const { rerender } = render(
      <ReadingLine
        what="sahara-shelter"
        items={[{ key: "d", title: "sahara-shelter", state: "busy" }]}
        facts={0}
      />,
    );
    expect(screen.getByTestId("reading-line").textContent).toContain("Reading sahara-shelter…");
    rerender(
      <ReadingLine
        what="sahara-shelter"
        items={[{ key: "d", title: "sahara-shelter", state: "done" }]}
        facts={0}
      />,
    );
    expect(screen.getByTestId("reading-line").textContent).toContain("Finding the facts");
    expect(screen.getByTestId("reading-line").getAttribute("data-state")).toBe("busy");
    rerender(
      <ReadingLine
        what="sahara-shelter"
        items={[{ key: "d", title: "sahara-shelter", state: "done" }]}
        facts={29}
      />,
    );
    expect(screen.getByTestId("reading-line").textContent).toContain(
      "Read sahara-shelter · 29 facts",
    );
    expect(screen.getByTestId("reading-line").textContent).not.toMatch(/[√✓]/);
  });

  it("says plainly when nothing could be read, and draws nothing with nothing added", () => {
    const { container, rerender } = render(<ReadingLine what="x.org" items={[]} facts={0} />);
    expect(container.textContent).toBe("");
    rerender(
      <ReadingLine
        what="x.org"
        items={[{ key: "s", title: "x.org", state: "failed" }]}
        facts={0}
      />,
    );
    expect(screen.getByTestId("reading-line").textContent).toContain("Couldn't read x.org");
  });
});

describe("Actions", () => {
  it("Enter presses the main action, not while typing in a box or when it can't be pressed", () => {
    const go = vi.fn();
    const { rerender } = render(
      <>
        <textarea data-testid="box" />
        <Actions onBack={vi.fn()} primary="Continue" onPrimary={go} />
      </>,
    );
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(go).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByTestId("box"), { key: "Enter" });
    expect(go).toHaveBeenCalledTimes(1);
    rerender(<Actions primary="Continue" onPrimary={go} disabled />);
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(go).toHaveBeenCalledTimes(1);
    // No Back on the first screen; Back when given.
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  });
});
