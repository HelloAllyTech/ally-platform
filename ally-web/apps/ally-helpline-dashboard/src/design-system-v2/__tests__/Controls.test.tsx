import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { InlineNotification } from "../adapters/Feedback";
import { TextArea, TextInput, Tooltip } from "../adapters/Controls";

const state = vi.hoisted(() => ({ on: false }));
vi.mock("../useDesignSystemV2", () => ({ useDesignSystemV2: () => state.on }));
vi.mock("@ally-ui-mono/ui-shared", () => ({
  TextInput: () => <div data-testid="old-input" />,
  TextArea: () => <div data-testid="old-area" />,
  Tooltip: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="old-tip">{children}</div>
  ),
  InlineNotification: () => <div data-testid="old-note" />,
}));

describe("helpline control adapters", () => {
  it("draw the old controls while the new look is off", () => {
    state.on = false;
    render(
      <>
        <TextInput id="a" labelText="Name" />
        <TextArea id="b" labelText="Notes" />
        <Tooltip label="Hi">
          <button>x</button>
        </Tooltip>
        <InlineNotification kind="info" title="Hello" />
      </>,
    );
    for (const id of ["old-input", "old-area", "old-tip", "old-note"])
      expect(screen.getByTestId(id)).toBeTruthy();
  });

  it("draw the library controls when the new look is on", () => {
    state.on = true;
    render(
      <>
        <TextInput id="a" labelText="Name" />
        <TextArea id="b" labelText="Notes" />
        <InlineNotification kind="info" title="Hello" />
      </>,
    );
    expect(screen.getByLabelText("Name")).toBeTruthy();
    expect(screen.getByLabelText("Notes")).toBeTruthy();
    expect(screen.getByText("Hello")).toBeTruthy();
    expect(screen.queryByTestId("old-input")).toBeNull();
  });

  it("keep the old control for props the library cannot draw", () => {
    state.on = true;
    render(<TextInput id="a" labelText={<b>Rich</b>} />);
    expect(screen.getByTestId("old-input")).toBeTruthy();
  });
});
