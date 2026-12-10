import React from "react";

import { render, screen } from "@testing-library/react";

import { BuildSection } from "../sections/Build";
import { TestItSection } from "../sections/TestIt";

vi.mock("../../Onboarding/create/ChatbotBuild", () => ({
  ChatbotBuild: ({ part }: { part: string }) => <div>{`builder:${part}`}</div>,
}));
vi.mock("../sections/Checkup", () => ({ CheckupSection: () => <div>checkup</div> }));
vi.mock("../sections/Personality", () => ({ PersonalitySection: () => <div>personality</div> }));

const props = (canEdit: boolean) =>
  ({
    bot: { id: "b1", archivedAt: null },
    canEdit,
    go: vi.fn(),
  }) as unknown as React.ComponentProps<typeof BuildSection>;

describe("Edit is the builder and nothing else", () => {
  it("an editor gets the Create and Build screen, with no parts to pick from", () => {
    render(<BuildSection {...props(true)} />);
    expect(screen.getByText("builder:screen")).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("personality")).toBeNull();
  });

  it("a viewer gets the read-only personality, not the builder", () => {
    render(<BuildSection {...props(false)} />);
    expect(screen.getByText("personality")).toBeTruthy();
    expect(screen.queryByText(/builder:/)).toBeNull();
  });
});

describe("Test it is its own tab", () => {
  it("an editor gets the check-up screen, with the saved tests inside it", () => {
    render(<TestItSection {...props(true)} />);
    expect(screen.getByText("builder:checkup")).toBeTruthy();
  });

  it("a viewer gets the read-only check-up", () => {
    render(<TestItSection {...props(false)} />);
    expect(screen.getByText("checkup")).toBeTruthy();
    expect(screen.queryByText(/builder:/)).toBeNull();
  });
});
