import React from "react";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({ set: vi.fn(), value: true }));
vi.mock("../useHomeField", () => ({
  useHomeField: () => ({ value: h.value, set: h.set, error: null }),
}));

const { SignOutOnCloseGroup } = await import("../sections/SignOutOnClose");

/** RX1 G2 (decision 8): the owner's switch, saved at once. */
describe("Sign people out when they close the page", () => {
  it("shows the stored choice and saves a change at once", async () => {
    render(<SignOutOnCloseGroup botId="b1" home={{ fields: {} } as never} disabled={false} />);
    const toggle = screen.getByRole("switch", {
      name: /Sign people out when they close the page/,
    });
    expect(toggle).toBeChecked();
    await userEvent.click(toggle);
    expect(h.set).toHaveBeenCalledWith(false, { now: true });
  });

  it("can't be changed without edit rights", () => {
    render(<SignOutOnCloseGroup botId="b1" home={{ fields: {} } as never} disabled />);
    expect(screen.getByRole("switch")).toBeDisabled();
  });
});
