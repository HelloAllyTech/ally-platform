import React from "react";

import { render, screen } from "@testing-library/react";

import { BuildSection } from "../sections/Build";

vi.mock("../../Onboarding/create/ChatbotBuild", () => ({
  ChatbotBuild: ({ part }: { part: string }) => <div>{`builder:${part}`}</div>,
}));
vi.mock("../sections/YourAnswers", () => ({ YourAnswers: () => <div>your-answers</div> }));
vi.mock("../sections/Checkup", () => ({ CheckupSection: () => <div>checkup</div> }));
vi.mock("../sections/Personality", () => ({ PersonalitySection: () => <div>personality</div> }));

const props = (canEdit: boolean) =>
  ({
    bot: { id: "b1", archivedAt: null },
    canEdit,
    go: vi.fn(),
    onPart: vi.fn(),
  }) as unknown as React.ComponentProps<typeof BuildSection>;

describe("Edit's parts", () => {
  it("How it answers holds the setup answers only; the builder is its own Fine-tune tab", () => {
    const { rerender } = render(<BuildSection {...props(true)} part="personality" />);
    expect(screen.getByRole("tab", { name: "Fine-tune" })).toBeTruthy();
    expect(screen.getByText("your-answers")).toBeTruthy();
    expect(screen.queryByText(/builder:/)).toBeNull();

    rerender(<BuildSection {...props(true)} part="tune" />);
    expect(screen.getByText("builder:screen")).toBeTruthy();
    expect(screen.queryByText("your-answers")).toBeNull();

    rerender(<BuildSection {...props(true)} part="checkup" />);
    expect(screen.getByText("builder:checkup")).toBeTruthy();
  });

  it("a viewer has no Fine-tune: the read-only personality under How it answers", () => {
    render(<BuildSection {...props(false)} part="tune" />);
    expect(screen.queryByRole("tab", { name: "Fine-tune" })).toBeNull();
    expect(screen.getByText("personality")).toBeTruthy();
    expect(screen.queryByText(/builder:/)).toBeNull();
  });
});
