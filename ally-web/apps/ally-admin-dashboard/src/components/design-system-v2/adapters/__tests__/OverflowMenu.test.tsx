import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { OverflowMenuItem } from "@ally-ui-mono/ui-shared";

import { OverflowMenu } from "../Controls";

const Icon = (p: { size?: number }) => <svg data-testid="icon" width={p.size} />;

describe("OverflowMenu adapter", () => {
  it("draws the design-system menu and runs the chosen item", async () => {
    const rename = vi.fn();
    render(
      <OverflowMenu iconDescription="More" renderIcon={Icon}>
        <OverflowMenuItem itemText="Rename" onClick={rename} />
        {false}
        <OverflowMenuItem itemText="Delete" isDelete onClick={() => undefined} />
      </OverflowMenu>,
    );
    expect(document.querySelector(".cds--overflow-menu")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    expect(rename).toHaveBeenCalledTimes(1);
  });

  it("a custom menu class keeps the old menu", () => {
    render(
      <OverflowMenu iconDescription="More" renderIcon={Icon} menuOptionsClass="x">
        <OverflowMenuItem itemText="Rename" onClick={() => undefined} />
      </OverflowMenu>,
    );
    expect(document.querySelector(".cds--overflow-menu")).not.toBeNull();
  });
});
