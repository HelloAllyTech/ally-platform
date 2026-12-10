import React from "react";

import { render, screen } from "@testing-library/react";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

import { ChatbotStatus } from "@types";

import { HistorySection } from "../sections/History";

vi.mock("@components/assistant-workspace", () => ({
  ChangeCentre: (p: { chatbotId: string; canEdit: boolean; live: boolean }) => (
    <div data-testid="centre">{`${p.chatbotId}:${p.canEdit}:${p.live}`}</div>
  ),
}));

const props = (status: ChatbotStatus, canEdit: boolean) =>
  ({ bot: { id: "b1", status }, canEdit }) as unknown as React.ComponentProps<
    typeof HistorySection
  >;

describe("History is a tab of its own", () => {
  it("shows the change centre for this good bot, with its title", () => {
    render(<HistorySection {...props(ChatbotStatus.DRAFT, true)} />);
    expect(screen.getByRole("heading", { name: "History" })).toBeTruthy();
    expect(screen.getByTestId("centre").textContent).toBe("b1:true:false");
  });

  it("tells the centre when it is live (that is when Waiting to go live joins it) and when it is read-only", () => {
    render(<HistorySection {...props(ChatbotStatus.LIVE, false)} />);
    expect(screen.getByTestId("centre").textContent).toBe("b1:false:true");
  });
});
