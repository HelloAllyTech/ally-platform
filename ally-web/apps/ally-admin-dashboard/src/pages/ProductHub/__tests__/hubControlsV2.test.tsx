import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import { Button } from "../HubButton";
import { Checkbox, InlineLoading, Modal, Select, TextInput } from "../HubControls";
import { SelectItem } from "@ally-ui-mono/ui-shared";

const withToggle = (on: boolean, ui: React.ReactElement) =>
  render(
    <Provider
      store={configureStore({
        reducer: { user: () => ({ features: on ? ["design_system_v2"] : [] }) },
      })}
    >
      {ui}
    </Provider>,
  );

describe("the Hub's controls draw the design system for everyone", () => {
  it("draws the design-system button whether or not the old toggle is set, and it still clicks", () => {
    const onClick = vi.fn();
    const { unmount } = withToggle(
      true,
      <Button kind="tertiary" size="sm" onClick={onClick}>
        Save
      </Button>,
    );
    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn.className).toContain("ds-type");
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    unmount();
    // The old toggle no longer decides anything: a person without it gets the new button too.
    withToggle(
      false,
      <Button kind="primary" size="sm">
        Save
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Save" }).className).toContain("ds-type");
  });

  it("labels and changes a text input and a checkbox the same way in the new look", () => {
    const onText = vi.fn();
    const onCheck = vi.fn();
    withToggle(
      true,
      <>
        <TextInput id="t" labelText="Name" value="" onChange={onText} />
        <Checkbox id="c" labelText="Required" checked={false} onChange={onCheck} />
      </>,
    );
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "x" } });
    expect(onText).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Required" }));
    expect(onCheck).toHaveBeenCalledWith(undefined, { checked: true, id: "c" });
  });

  it("shows a select's current choice, and an empty value reads as the empty row", () => {
    const onChange = vi.fn();
    withToggle(
      true,
      <Select id="s" labelText="Owner" hideLabel value="" onChange={onChange}>
        <SelectItem value="" text="Add person" />
        <SelectItem value="7" text="Asha" />
      </Select>,
    );
    const box = screen.getByRole("combobox", { name: "Owner" });
    expect(box).toHaveTextContent("Add person");
  });

  it("draws a dialog with Carbon-style props, and its buttons call the same handlers", () => {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    withToggle(
      true,
      <Modal
        open
        modalHeading="Edit check"
        primaryButtonText="Save"
        secondaryButtonText="Cancel"
        onRequestSubmit={onSubmit}
        onRequestClose={onClose}
      >
        body
      </Modal>,
    );
    expect(screen.getByRole("dialog", { name: "Edit check" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the loading words for screen readers", () => {
    withToggle(true, <InlineLoading description="Loading settings" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading settings");
  });
});
