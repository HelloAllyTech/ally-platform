import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

import type { TemplateCatalogue } from "@types";

import { GROUPS, SCRATCH, groupsOf, templateOf } from "../groups";
import { Actions } from "../parts";
import { ReadingLine } from "../ReadingLine";

/** UX3 Part 2: the new onboarding's pieces. */
const card = (id: string, name = id) => ({ id, name, setup: [] }) as never;
const catalogue = {
  suggested: null,
  groups: [
    {
      id: "organisations",
      name: "",
      templates: [card("services"), card("helpline"), card("practice", "Practice")],
    },
    { id: "businesses", name: "", templates: [card("clinic", "Clinic or doctor"), card("salon")] },
  ],
} as unknown as TemplateCatalogue;

describe("groups", () => {
  it("four cards for nonprofits, each with a question; only the examples this account has", () => {
    expect(GROUPS.map(g => g.id)).toEqual(["support", "services", "supporters", "team"]);
    const shown = groupsOf(catalogue);
    expect(shown.map(g => g.id)).toEqual(["support", "services"]);
    expect(shown.find(g => g.id === "support")!.templates.map(t => t.id)).toEqual([
      "helpline",
      "practice",
    ]);
  });

  it("no for-profit business cards (customers, firm)", () => {
    const ids = GROUPS.map(g => g.id as string);
    expect(ids).not.toContain("customers");
    expect(ids).not.toContain("firm");
  });

  it("Start from scratch is its own choice: no group, so it never picks a template", () => {
    expect(GROUPS.map(g => g.id as string)).not.toContain(SCRATCH);
    expect(templateOf(undefined, null)).toBeNull();
  });

  it("a card with one example picks it; with several, the chip chosen", () => {
    const [support, services] = groupsOf(catalogue);
    expect(templateOf(services, null)?.id).toBe("services");
    expect(templateOf(support, null)).toBeNull();
    expect(templateOf(support, "practice")?.id).toBe("practice");
  });

  it("People who need support offers the Mental health resource directory as a chip beside the helpline ones", () => {
    const support = groupsOf({
      suggested: null,
      groups: [
        {
          id: "organisations",
          name: "",
          templates: [card("helpline"), card("mh_directory", "Mental health resource directory")],
        },
        { id: "businesses", name: "", templates: [card("practice")] },
      ],
    } as unknown as TemplateCatalogue).find(g => g.id === "support")!;
    expect(support.templates.map(t => t.id)).toEqual(["helpline", "practice", "mh_directory"]);
    expect(templateOf(support, "mh_directory")?.name).toBe("Mental health resource directory");
    expect(templateOf(support, null)).toBeNull();
  });

  it("People who need support offers the eight single-session templates as chips after NP1's", () => {
    const ssi = [
      "ssi_small_steps",
      "ssi_be_kind",
      "ssi_worried_child",
      "ssi_you_can_change",
      "ssi_session_prep",
      "ssi_stress_can_help",
      "ssi_values",
      "ssi_reaching_out",
    ];
    const support = groupsOf({
      suggested: null,
      groups: [
        {
          id: "organisations",
          name: "",
          templates: [
            card("helpline"),
            card("mh_directory"),
            card("waitlist"),
            ...ssi.map(id => card(id)),
          ],
        },
        { id: "businesses", name: "", templates: [card("practice")] },
      ],
    } as unknown as TemplateCatalogue).find(g => g.id === "support")!;
    expect(support.templates.map(t => t.id)).toEqual([
      "helpline",
      "practice",
      "mh_directory",
      "waitlist",
      ...ssi,
    ]);
    expect(templateOf(support, "ssi_worried_child")?.id).toBe("ssi_worried_child");
    // Still four cards: the sessions are chips on an existing one, not a fifth card.
    expect(GROUPS).toHaveLength(4);
  });

  it("WP1: Your own team offers Team wellbeing pulse as a chip beside the handbook ones", () => {
    const team = groupsOf({
      suggested: null,
      groups: [
        {
          id: "organisations",
          name: "",
          templates: [card("training"), card("wellbeing_pulse", "Team wellbeing pulse")],
        },
        { id: "businesses", name: "", templates: [card("handbook")] },
      ],
    } as unknown as TemplateCatalogue).find(g => g.id === "team")!;
    expect(team.templates.map(t => t.id)).toEqual(["training", "handbook", "wellbeing_pulse"]);
    expect(templateOf(team, "wellbeing_pulse")?.name).toBe("Team wellbeing pulse");
  });
});

describe("NP1: five more organisation templates as chips", () => {
  const all = groupsOf({
    suggested: null,
    groups: [
      {
        id: "organisations",
        name: "",
        templates: [
          card("helpline"),
          card("services"),
          card("supporters"),
          card("support_groups", "Peer support groups"),
          card("carers", "Family and carers’ support"),
          card("waitlist", "First appointment and waiting list"),
          card("workshops", "Workshops and events"),
          card("partners", "Partners and funders"),
        ],
      },
      { id: "businesses", name: "", templates: [card("practice")] },
    ],
  } as unknown as TemplateCatalogue);
  const group = (id: string) => all.find(g => g.id === id)!;

  it("People who need support offers support groups, carers and the waiting list", () => {
    expect(group("support").templates.map(t => t.id)).toEqual([
      "helpline",
      "practice",
      "support_groups",
      "carers",
      "waitlist",
    ]);
    expect(templateOf(group("support"), "carers")?.name).toBe("Family and carers’ support");
  });

  it("Workshops sit with services, Partners and funders with donors and volunteers", () => {
    expect(group("services").templates.map(t => t.id)).toEqual(["services", "workshops"]);
    expect(group("supporters").templates.map(t => t.id)).toEqual(["supporters", "partners"]);
    // Two examples on a card now: it asks which is closest instead of picking one.
    expect(templateOf(group("services"), null)).toBeNull();
    expect(templateOf(group("supporters"), "partners")?.name).toBe("Partners and funders");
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
