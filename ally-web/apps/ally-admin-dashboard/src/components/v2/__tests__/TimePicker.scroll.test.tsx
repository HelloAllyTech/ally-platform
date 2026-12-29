import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TimePicker } from "../Forms";

describe("SV3-23 (E-23b): a list of times opens at the chosen time", () => {
  const scrolled: string[] = [];
  const original = Element.prototype.scrollIntoView;
  afterEach(() => {
    Element.prototype.scrollIntoView = original;
    scrolled.length = 0;
  });

  it("scrolls the chosen time into view, not 00:00, and follows the arrow keys", () => {
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this.textContent ?? "");
    });
    render(<TimePicker label="From" value="10:00" onChange={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: /From/ }));
    expect(scrolled.at(-1)).toContain("10:00");
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowDown" });
    expect(scrolled.at(-1)).toContain("10:15");
  });
});
