import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ChatComposer } from "../ChatComposer";

describe("ChatComposer", () => {
  it("names the message box for screen readers", () => {
    render(<ChatComposer onSend={vi.fn()} onStop={vi.fn()} isStreaming={false} />);
    expect(screen.getByLabelText("Your message").tagName).toBe("TEXTAREA");
  });
});
