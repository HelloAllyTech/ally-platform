import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

import { SourceChip } from "@components/good-bots";

import { SwitchRow } from "../ui/SwitchRow";

import { SAFETY_PRIVACY_COPY } from "../copy/safetyPrivacy";
import { exampleTime } from "../userLists/AssistantBlock";
import { HumanContactField } from "../safety/SafetyFields";

/** FX1 Part 3: the TF2 polish rows. */
describe("Save contact with nothing given (N20)", () => {
  it("says what's missing and saves nothing, never 'Saved.'", async () => {
    const save = vi.fn().mockResolvedValue(null);
    render(<HumanContactField value={{}} disabled={false} save={save} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAFETY_PRIVACY_COPY.contact.save }));
    });
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText(SAFETY_PRIVACY_COPY.contact.empty)).toBeInTheDocument();
    expect(screen.queryByText(SAFETY_PRIVACY_COPY.saved)).toBeNull();
  });

  it("clearing a contact that was saved still saves", async () => {
    const save = vi.fn().mockResolvedValue(null);
    render(
      <HumanContactField value={{ phone: "+91 20 4100 7788" }} disabled={false} save={save} />,
    );
    fireEvent.change(screen.getByLabelText(SAFETY_PRIVACY_COPY.contact.phone), {
      target: { value: "" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAFETY_PRIVACY_COPY.contact.save }));
    });
    expect(save).toHaveBeenCalledWith({ humanContact: {} });
  });
});

describe("switches have names (N29)", () => {
  it("is named by its own words, the hint apart", () => {
    render(
      <SwitchRow
        label="Booking confirmations"
        hint="A message after a booking is made."
        checked={false}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("switch", { name: "Booking confirmations" })).toBeInTheDocument();
  });
});

describe("example times are in the future (N33)", () => {
  it("a week from today at 11:00", () => {
    // Thursday 3 Dec 2026 → Thursday 10 Dec.
    expect(exampleTime(new Date(2026, 11, 3, 9, 0))).toBe("Thu 10 Dec, 11:00");
  });
});

describe("a document's source reads as text (N34)", () => {
  it("links a web page, never a document: address", () => {
    const { container, rerender } = render(
      <SourceChip label="mann-saathi.pdf, page 1" href="document:8f2282e0#page=1" />,
    );
    expect(container.querySelector("a")).toBeNull();
    expect(screen.getByText("mann-saathi.pdf, page 1")).toBeInTheDocument();
    rerender(<SourceChip label="mannsaathi.org" href="https://mannsaathi.org/" />);
    expect(container.querySelector("a")?.getAttribute("href")).toBe("https://mannsaathi.org/");
  });
});
