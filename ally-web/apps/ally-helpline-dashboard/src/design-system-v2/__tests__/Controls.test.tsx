import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { InlineNotification } from "../adapters/Feedback";
import { TextArea, TextInput, Tooltip } from "../adapters/Controls";

vi.mock("@ally-ui-mono/ui-shared", () => ({
  TextInput: () => <div data-testid="old-input" />,
  TextArea: () => <div data-testid="old-area" />,
  Tooltip: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="old-tip">{children}</div>
  ),
  InlineNotification: () => <div data-testid="old-note" />,
}));

describe("helpline control adapters", () => {
  it("draw the library controls", () => {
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
    render(<TextInput id="a" labelText={<b>Rich</b>} />);
    expect(screen.getByTestId("old-input")).toBeTruthy();
  });
});
