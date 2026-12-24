import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SCRATCH } from "../../Onboarding/flow/groups";
import { STATIC_TILES } from "../../Onboarding/flow/staticTiles";
import { INITIAL, PAGE, PAGE_LARGE, sortTiles, TemplateGallery } from "../TemplateGallery";

import type { LandingTile } from "../../Onboarding/flow/staticTiles";

/** The landing page's templates: tabs, sort, search and ten at a time, Start from scratch always first. */
const cards = () =>
  screen
    .getAllByRole("button")
    .filter(b => /^flow-(template-|scratch)/.test(b.getAttribute("data-testid") ?? ""))
    .map(b => (b.getAttribute("data-testid") ?? "").replace("flow-template-", ""));

const tile = (id: string, extra: Partial<LandingTile> = {}): LandingTile => ({
  id,
  name: id,
  line: "",
  tab: "support",
  added: "2026-11-20",
  installs: 0,
  ...extra,
});

const renderGallery = (onChoose = vi.fn(), initialCount?: number) => {
  render(<TemplateGallery tiles={STATIC_TILES} onChoose={onChoose} initialCount={initialCount} />);
  return onChoose;
};

describe("sortTiles", () => {
  const tiles = [
    tile("b", { name: "Bravo", installs: 0, added: "2026-12-07" }),
    tile("a", { name: "alpha", installs: 3, added: "2026-11-20" }),
    tile("c", { name: "Charlie", installs: 3, added: "2026-12-07" }),
    tile("d", { name: "Delta", installs: 0, added: "2026-11-20" }),
  ];
  const ids = (sort: Parameters<typeof sortTiles>[1]) => sortTiles(tiles, sort).map(t => t.id);

  it("Popular: most made first; ties keep the curated order", () => {
    expect(ids("popular")).toEqual(["a", "c", "b", "d"]);
  });
  it("Newest and Oldest by when the template joined; ties keep the curated order", () => {
    expect(ids("newest")).toEqual(["b", "c", "a", "d"]);
    expect(ids("oldest")).toEqual(["a", "d", "b", "c"]);
  });
  it("A to Z ignores case", () => {
    expect(ids("az")).toEqual(["a", "b", "c", "d"]);
  });
  it("leaves the list it was given alone", () => {
    sortTiles(tiles, "az");
    expect(tiles.map(t => t.id)).toEqual(["b", "a", "c", "d"]);
  });
});

describe("TemplateGallery", () => {
  it("every template says Use this template; scratch says Start blank and does not claim to decide everything", () => {
    renderGallery();
    for (const id of cards().slice(1)) {
      expect(screen.getByTestId(`flow-template-${id}`)).toHaveTextContent("Use this template");
    }
    const scratch = screen.getByTestId("flow-scratch");
    expect(scratch).toHaveTextContent("Start blank");
    expect(scratch).not.toHaveTextContent(/decide everything/i);
  });

  // S-152: the cards were the shared Button, which (with the new design system on for everyone)
  // drops its className, so every card collapsed to one cut-off 40px line. Each card is now the
  // design system's interactive Card, with its layout on an inner body the Card can't strip.
  it("each card is one interactive card whose layout body survives, and Enter chooses it", () => {
    const onChoose = renderGallery();
    for (const id of ["flow-scratch", "flow-template-helpline"]) {
      const card = screen.getByTestId(id);
      expect(card).toHaveAttribute("role", "button");
      expect(card).toHaveAttribute("tabindex", "0");
      expect(card.querySelector(":scope > .ally-landing__card-body")).not.toBeNull();
    }
    fireEvent.keyDown(screen.getByTestId("flow-template-helpline"), { key: "Enter" });
    expect(onChoose).toHaveBeenCalledWith("helpline");
  });

  it("shows up to fifty templates at first, with no button when they all fit", () => {
    renderGallery();
    const first = cards();
    expect(first[0]).toBe("flow-scratch");
    expect(first.slice(1, 4)).toEqual(["helpline", "services", "supporters"]);
    expect(INITIAL).toBe(50);
    expect(first).toHaveLength(Math.min(INITIAL, STATIC_TILES.length) + 1);
    expect(screen.queryByTestId("flow-more")).toBeNull();
  });

  it("past the first page, shows ten more at a time and says how many are showing", () => {
    renderGallery(vi.fn(), PAGE);
    expect(cards()).toHaveLength(PAGE + 1);
    expect(screen.getByTestId("flow-shown")).toHaveTextContent(
      `Showing ${PAGE} of ${STATIC_TILES.length}`,
    );
    // 20 templates: ten left, so no bigger step; the press shows them all, then the buttons go.
    expect(screen.getByTestId("flow-more")).toHaveTextContent("Show 10 more");
    expect(screen.queryByTestId("flow-more-large")).toBeNull();
    fireEvent.click(screen.getByTestId("flow-more"));
    expect(cards()).toHaveLength(STATIC_TILES.length + 1);
    expect(screen.queryByTestId("flow-more-bar")).toBeNull();
  });

  it("offers a bigger step of up to fifty while more than ten are left", () => {
    renderGallery(vi.fn(), 5);
    expect(screen.getByTestId("flow-more")).toHaveTextContent("Show 10 more");
    expect(screen.getByTestId("flow-more-large")).toHaveTextContent(
      `Show ${Math.min(PAGE_LARGE, STATIC_TILES.length - 5)} more`,
    );
    fireEvent.click(screen.getByTestId("flow-more-large"));
    expect(cards()).toHaveLength(STATIC_TILES.length + 1);
    expect(screen.queryByTestId("flow-more-bar")).toBeNull();
  });

  it("a tab shows only its use case, with Start from scratch still first", () => {
    renderGallery();
    fireEvent.click(screen.getByTestId("landing-tab-sessions"));
    expect(screen.getByTestId("landing-tab-sessions")).toHaveAttribute("aria-selected", "true");
    const shown = cards();
    expect(shown[0]).toBe("flow-scratch");
    expect(shown.slice(1).every(id => id.startsWith("ssi_"))).toBe(true);
    expect(shown).toHaveLength(9);
    expect(screen.queryByTestId("flow-more")).toBeNull();

    fireEvent.click(screen.getByTestId("landing-tab-supporters"));
    expect(cards()).toEqual(["flow-scratch", "supporters", "partners"]);
  });

  it("every tab has its count, and the arrow keys move between tabs", () => {
    renderGallery();
    expect(screen.getByTestId("landing-tab-all")).toHaveTextContent(`All${STATIC_TILES.length}`);
    expect(screen.getByTestId("landing-tab-team")).toHaveTextContent("For your team2");
    fireEvent.keyDown(screen.getByTestId("landing-tab-all"), { key: "ArrowRight" });
    expect(screen.getByTestId("landing-tab-support")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("landing-tab-support")).toHaveFocus();
    fireEvent.keyDown(screen.getByTestId("landing-tab-support"), { key: "End" });
    expect(screen.getByTestId("landing-tab-team")).toHaveAttribute("aria-selected", "true");
  });

  it("search narrows every tab's count; with no match, Start from scratch stays and says so", () => {
    renderGallery();
    fireEvent.change(screen.getByTestId("flow-search"), { target: { value: "student" } });
    expect(cards()).toEqual(["flow-scratch", "ssi_you_can_change", "ssi_stress_can_help"]);
    expect(screen.getByTestId("landing-tab-sessions")).toHaveTextContent("Guided sessions2");
    expect(screen.getByTestId("landing-tab-support")).toHaveTextContent("Mental health support0");

    fireEvent.change(screen.getByTestId("flow-search"), { target: { value: "zebra" } });
    expect(cards()).toEqual(["flow-scratch"]);
    expect(screen.getByTestId("flow-none")).toHaveTextContent("No templates match “zebra” here");
  });

  it("sorts with the design language's dropdown, never a native select", () => {
    const { container } = render(<TemplateGallery tiles={STATIC_TILES} onChoose={vi.fn()} />);
    expect(container.querySelector("select")).toBeNull();
    fireEvent.click(within(screen.getByTestId("landing-sort")).getByRole("combobox"));
    expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual([
      "Popular",
      "Newest",
      "Oldest",
      "A to Z",
    ]);
    fireEvent.click(screen.getByRole("option", { name: "A to Z" }));
    expect(cards().slice(0, 3)).toEqual(["flow-scratch", "ssi_be_kind", "updates"]);
  });

  it("a card chooses its template; Start from scratch chooses a blank one", () => {
    const onChoose = renderGallery();
    fireEvent.click(screen.getByTestId("flow-template-helpline"));
    expect(onChoose).toHaveBeenLastCalledWith("helpline");
    fireEvent.click(screen.getByTestId("flow-scratch"));
    expect(onChoose).toHaveBeenLastCalledWith(SCRATCH);
  });
});
