import { useState } from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Combobox } from "../components/Combobox";
import { Dialog } from "../components/Overlay";

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open it</button>
      <Dialog open={open} onOpenChange={setOpen} title="Hello">
        body
      </Dialog>
    </>
  );
}

describe("overlay fixes", () => {
  it("gives focus back to the button that opened a dialog", async () => {
    render(<Harness />);
    const opener = screen.getByText("Open it");
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("draws the combobox list outside its field, so a dialog body cannot clip it", () => {
    const options = [{ value: "a", label: "Alpha" }];
    const { container } = render(
      <Combobox aria-label="Pick" options={options} onValueChange={() => {}} />,
    );
    fireEvent.focus(screen.getByRole("combobox"));
    const option = screen.getByRole("option", { name: "Alpha" });
    expect(container.contains(option)).toBe(false);
  });
});
