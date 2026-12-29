import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Field, Input } from "../index";

describe("Field labelAddon", () => {
  it("shows the addon right after the label, and the label still names the control", () => {
    render(
      <Field label="Owner" labelAddon={<button aria-label="About owner">?</button>}>
        <Input />
      </Field>,
    );
    expect(screen.getByRole("textbox", { name: "Owner" })).toBeInTheDocument();
    const label = screen.getByText("Owner");
    expect(label.nextElementSibling).toBe(screen.getByRole("button", { name: "About owner" }));
  });

  it("draws just the label when there is no addon", () => {
    render(
      <Field label="Owner">
        <Input />
      </Field>,
    );
    expect(screen.getByText("Owner").parentElement?.tagName).toBe("DIV");
  });
});
