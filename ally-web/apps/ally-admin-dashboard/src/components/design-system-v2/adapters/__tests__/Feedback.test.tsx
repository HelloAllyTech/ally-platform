import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { InlineNotification, SkeletonText } from "../Feedback";

describe("Feedback adapters", () => {
  it("a plain notification becomes the design-system message", () => {
    render(<InlineNotification kind="error" title="Failed" subtitle="Try again" hideCloseButton />);
    expect(screen.getByRole("alert").className).toContain("ds-type");
    expect(screen.getByText("Try again")).toBeInTheDocument();
  });

  it("a notification with a close handler keeps the old one", () => {
    render(<InlineNotification kind="info" title="Hello" onClose={() => undefined} />);
    expect(screen.queryByRole("status")?.className ?? "").not.toContain("ds-type");
  });

  it("skeleton text is hidden from assistive tech", () => {
    const { container } = render(<SkeletonText paragraph lineCount={3} />);
    expect(container.querySelectorAll("[aria-hidden] > div").length).toBe(3);
  });
});
