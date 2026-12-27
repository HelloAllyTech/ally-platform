import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  Button,
  Checkbox,
  Dialog,
  Field,
  Input,
  Select,
  Spinner,
} from "@ally-ui-mono/design-system";

describe("the Hub draws the design-system controls", () => {
  it("draws the design-system button and it still clicks", () => {
    const onClick = vi.fn();
    render(
      <Button variant="secondary" size="sm" onClick={onClick}>
        Save
      </Button>,
    );
    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn.className).toContain("ds-type");
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("labels and changes a text input and a checkbox", () => {
    const onText = vi.fn();
    const onCheck = vi.fn();
    render(
      <>
        <Field id="t" label="Name">
          <Input value="" onChange={onText} />
        </Field>
        <Checkbox label="Required" checked={false} onCheckedChange={onCheck} />
      </>,
    );
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "x" } });
    expect(onText).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Required" }));
    expect(onCheck).toHaveBeenCalledWith(true);
  });

  it("shows a select's current choice", () => {
    render(
      <Select
        id="s"
        aria-label="Owner"
        value="7"
        options={[
          { value: "5", label: "Add person" },
          { value: "7", label: "Asha" },
        ]}
        onValueChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("combobox", { name: "Owner" })).toHaveTextContent("Asha");
  });

  it("draws a dialog whose buttons call their handlers", () => {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    render(
      <Dialog
        open
        title="Edit check"
        onOpenChange={o => {
          if (!o) onClose();
        }}
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={onSubmit}>Save</Button>
          </>
        }
      >
        body
      </Dialog>,
    );
    expect(screen.getByRole("dialog", { name: "Edit check" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the loading words for screen readers", () => {
    render(<Spinner label="Loading settings" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading settings");
  });
});
