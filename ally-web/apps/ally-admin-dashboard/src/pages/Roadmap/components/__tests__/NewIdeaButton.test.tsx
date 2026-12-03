import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { NewIdeaButton } from "../NewIdeaButton";

vi.mock("@components/idea-capture/IdeaCapture", () => ({
  IdeaCaptureLauncher: () => <button type="button">the idea bulb</button>,
}));

describe("NewIdeaButton", () => {
  it("is the idea bulb alone: Report a bug moved to the sidebar's quick actions", () => {
    render(
      <MemoryRouter>
        <NewIdeaButton />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "the idea bulb" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /report a bug/i })).not.toBeInTheDocument();
  });

  it("draws nothing where the page has its own Start new draft button", () => {
    const { container } = render(
      <MemoryRouter>
        <NewIdeaButton withIdea={false} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: "the idea bulb" })).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });
});
