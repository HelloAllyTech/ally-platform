import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { InlineNotification, SkeletonText } from "../Feedback";

const toggle = vi.hoisted(() => ({ v2: false }));
vi.mock("@hooks/useDesignSystemV2", () => ({ useDesignSystemV2: () => toggle.v2 }));

describe("Feedback adapters", () => {
  it("toggle off: draws the old notification", () => {
    toggle.v2 = false;
    render(<InlineNotification kind="error" title="Failed" subtitle="Try again" hideCloseButton />);
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.queryByRole("alert")?.className ?? "").not.toContain("ds-type");
  });

  it("toggle on: a plain notification becomes the design-system message", () => {
    toggle.v2 = true;
    render(<InlineNotification kind="error" title="Failed" subtitle="Try again" hideCloseButton />);
    expect(screen.getByRole("alert").className).toContain("ds-type");
    expect(screen.getByText("Try again")).toBeInTheDocument();
  });

  it("toggle on: a notification with a close handler keeps the old one", () => {
    toggle.v2 = true;
    render(<InlineNotification kind="info" title="Hello" onClose={() => undefined} />);
    expect(screen.queryByRole("status")?.className ?? "").not.toContain("ds-type");
  });

  it("toggle on: skeleton text is hidden from assistive tech", () => {
    toggle.v2 = true;
    const { container } = render(<SkeletonText paragraph lineCount={3} />);
    expect(container.querySelectorAll("[aria-hidden] > div").length).toBe(3);
  });
});
