import "@constants";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { TemplateCatalogue, TemplateInstallResult } from "@types";

import { TemplateResult, TemplateSetup } from "../TemplateSetup";

const card = (id: string, group: "organisations" | "businesses", extra = {}) => ({
  id,
  group,
  name: `Name ${id}`,
  one_liner: `Line ${id}`,
  for: "Anyone",
  icon: group === "organisations" ? id : "🩺",
  purpose: "answer",
  pack: null,
  hand_over: true,
  memory: false,
  lists: [{ key: "callback_requests", name: "Callback requests", optional: false, has: false }],
  setup: [
    { key: "helpline", ask: "What’s your helpline number?", kind: "phone" as const },
    { key: "benefits", ask: "Benefits?", kind: "yes_no" as const },
    {
      key: "languages",
      ask: "Which languages?",
      kind: "choices" as const,
      choices: ["English", "Hindi"],
    },
  ],
  checkups: 7,
  suggested: false,
  ...extra,
});

const CATALOGUE: TemplateCatalogue = {
  suggested: "dental",
  groups: [
    {
      id: "organisations",
      name: "For organisations",
      templates: [card("helpline", "organisations")],
    },
    {
      id: "businesses",
      name: "For businesses",
      // A staff-made one: the built-in business templates were deleted in Dec 2026.
      templates: [card("dental", "businesses", { suggested: true, pack: "Medical safety" })],
    },
  ],
};

describe("TemplateSetup", () => {
  it("shows For organisations, then For businesses, with the suggested badge", () => {
    render(<TemplateSetup catalogue={CATALOGUE} onSubmit={vi.fn()} />);
    const groups = screen.getAllByRole("region");
    expect(groups.map(g => g.getAttribute("aria-label"))).toEqual([
      "For organisations",
      "For businesses",
    ]);
    const dental = screen.getByTestId("template-card-dental");
    expect(within(dental).getByText("Suggested for you")).toBeTruthy();
    expect(within(dental).getByText("Safety: Medical safety")).toBeTruthy();
    expect(within(dental).getByText("Sets up: Callback requests")).toBeTruthy();
    expect(within(dental).getByText("Asks you 3 questions")).toBeTruthy();
  });

  it("draws the motif a template names, and falls back to its emoji otherwise", () => {
    const catalogue: TemplateCatalogue = {
      ...CATALOGUE,
      groups: [
        CATALOGUE.groups[0],
        {
          id: "businesses",
          name: "For businesses",
          templates: [card("brand_new", "businesses")],
        },
      ],
    };
    render(<TemplateSetup catalogue={catalogue} onSubmit={vi.fn()} />);
    const helpline = screen.getByTestId("template-card-helpline");
    expect(helpline.querySelector("svg.ally-templates__motif")).toBeTruthy();
    const unknown = screen.getByTestId("template-card-brand_new");
    expect(unknown.querySelector("svg")).toBeNull();
    expect(within(unknown).getByText("🩺")).toBeTruthy();
  });

  it("opens on a template picked before signing in, once its catalogue is in", () => {
    const { rerender } = render(
      <TemplateSetup catalogue={undefined} loading initialId="helpline" onSubmit={vi.fn()} />,
    );
    expect(screen.queryByText("A few questions to make it yours")).toBeNull();
    rerender(<TemplateSetup catalogue={CATALOGUE} initialId="helpline" onSubmit={vi.fn()} />);
    expect(screen.getByText("A few questions to make it yours")).toBeTruthy();
    expect(screen.getByText("Name helpline")).toBeTruthy();
  });

  it("shows the catalogue when the picked template isn't in it", () => {
    render(<TemplateSetup catalogue={CATALOGUE} initialId="gone" onSubmit={vi.fn()} />);
    expect(screen.getByTestId("template-card-helpline")).toBeTruthy();
  });

  it("asks the setup questions, each skippable, and sends only what was answered", () => {
    const onSubmit = vi.fn();
    render(<TemplateSetup catalogue={CATALOGUE} askName onSubmit={onSubmit} />);
    fireEvent.click(screen.getByTestId("template-card-helpline"));
    expect(screen.getByText("A few questions to make it yours")).toBeTruthy();
    expect(
      screen.getAllByText(
        "Leave it blank and we'll put in a sample you replace before turning it on.",
      ),
    ).toHaveLength(3);

    fireEvent.change(screen.getByRole("textbox", { name: "What's it called?" }), {
      target: { value: "Hope Line" },
    });
    // TF1 round 2, S-1: the helpline is a phone field of its own.
    const phone = screen.getByRole("textbox", { name: "What’s your helpline number?" });
    expect(phone.getAttribute("type")).toBe("tel");
    fireEvent.change(phone, { target: { value: "1800-123-4567" } });
    fireEvent.click(screen.getByRole("radio", { name: "Yes" }));
    fireEvent.click(screen.getByRole("button", { name: "Hindi" }));
    fireEvent.click(screen.getByTestId("template-set-up"));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ id: "helpline" }),
      { helpline: "1800-123-4567", benefits: true, languages: ["Hindi"] },
      "Hope Line",
    );
  });

  it("offers “About this template” beside a card that has a note, without making it part of the card", () => {
    const about = {
      what: "A short neutral note about what it is.",
      who: "Anyone who sets it up.",
      how: "It answers, then asks one question.",
      science: "A neutral sentence about the evidence.",
      evidence: "guidance" as const,
      sources: [{ title: "A source", url: "https://example.org/a" }],
      limits: "It does not diagnose.",
      before_live: "Read the documents first.",
    };
    const onSubmit = vi.fn();
    const catalogue: TemplateCatalogue = {
      ...CATALOGUE,
      groups: [
        {
          id: "organisations",
          name: "For organisations",
          templates: [
            card("helpline", "organisations", { about, documents: [{ title: "Read me" }] }),
            card("other", "organisations"),
          ],
        },
      ],
    };
    render(<TemplateSetup catalogue={catalogue} onSubmit={onSubmit} />);

    expect(screen.queryByTestId("template-about-other")).toBeNull();
    const open = screen.getByTestId("template-about-helpline");
    expect(
      within(screen.getByTestId("template-card-helpline")).queryByText("About this template"),
    ).toBeNull();

    fireEvent.click(open);
    const panel = screen.getByRole("dialog");
    expect(within(panel).getByText("Based on expert guidance")).toBeTruthy();
    expect(within(panel).getByText("Read me")).toBeTruthy();
    // Opening the note doesn't choose the template.
    expect(screen.queryByTestId("template-set-up")).toBeNull();

    fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // Chosen, its setup screen offers the same note.
    fireEvent.click(screen.getByTestId("template-card-helpline"));
    expect(screen.getByTestId("template-about-chosen")).toBeTruthy();
  });

  it("says when the templates didn't load, with Try again", () => {
    const onRetry = vi.fn();
    render(<TemplateSetup catalogue={undefined} failed onRetry={onRetry} onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe("TemplateResult", () => {
  const result = (pack: TemplateInstallResult["pack"]): TemplateInstallResult => ({
    template: { id: "supporters", name: "Donors and volunteers" },
    added: ["Ways to give", "Volunteer shifts"],
    skipped: ["Callback requests"],
    pack,
    checkups: 7,
    examples: 0,
    channels: null,
  });

  it("names what was added, what was kept, and the checkup", () => {
    render(
      <TemplateResult
        result={result({ outcome: "none" })}
        onDone={vi.fn()}
        onRunCheckup={vi.fn()}
      />,
    );
    expect(screen.getByText("Added: Ways to give, Volunteer shifts.")).toBeTruthy();
    expect(
      screen.getByText("You already have Callback requests, so we left it as it is."),
    ).toBeTruthy();
    expect(screen.getByText("7 checkup questions added.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Run the checkup" })).toBeTruthy();
  });

  it("names the starter documents it added", () => {
    render(
      <TemplateResult
        result={{ ...result({ outcome: "none" }), documents: ["How we work", "Our rules"] }}
        onDone={vi.fn()}
      />,
    );
    expect(screen.getByText("Starter documents added: How we work, Our rules.")).toBeTruthy();
  });

  it("tells the owner when a stricter pack was kept", () => {
    render(
      <TemplateResult
        result={result({ outcome: "kept", pack: "Mental health safety", asked: "Medical safety" })}
        onDone={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        "Your good bot already uses Mental health safety, which is stricter. We kept it.",
      ),
    ).toBeTruthy();
  });
});
