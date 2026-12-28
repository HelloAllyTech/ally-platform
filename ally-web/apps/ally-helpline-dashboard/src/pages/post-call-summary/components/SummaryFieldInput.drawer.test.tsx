import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import Drawer from "@components/drawer/Drawer";

import { FieldType, SummaryField } from "../types";
import SummaryFieldInput from "./SummaryFieldInput";

const field = {
  key: "gender",
  label: "Gender",
  type: FieldType.Dropdown,
  isEditable: true,
} as unknown as SummaryField;

describe("SummaryFieldInput inside the summary side panel", () => {
  // The side panel is modal: it turns off pointer events and pulls focus back
  // from anything outside it. The list used to render outside, so it opened but
  // nothing in it could be picked. user-event honours pointer-events, as a
  // browser does; fireEvent would pass either way.
  it("lets the counsellor search and pick an option", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Drawer open onClose={vi.fn()} title="Summary">
        <SummaryFieldInput
          field={field}
          value={null}
          disabled={false}
          options={["Female", "Male", "Other"]}
          onChange={onChange}
        />
      </Drawer>,
    );

    await user.click(screen.getByRole("button", { name: "Toggle options" }));
    await user.type(screen.getByRole("combobox", { name: "Search" }), "oth");
    await user.click(screen.getByRole("option", { name: "Other" }));

    expect(onChange).toHaveBeenCalledWith("gender", "Other");
  });
});
