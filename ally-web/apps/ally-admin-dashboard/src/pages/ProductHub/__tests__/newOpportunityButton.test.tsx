import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NewOpportunityButton } from "../home/NewOpportunityButton";

const api = vi.hoisted(() => ({
  send: vi.fn(),
  start: vi.fn(async () => ({ id: "i-1", state: "in_interview" })),
}));

vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, m: string) => m }));
vi.mock("@api/productHubFrontDoor", () => ({
  useSendHubComposerMutation: () => [
    (args: unknown) => ({ unwrap: () => api.send(args) }),
    { isLoading: false },
  ],
}));
vi.mock("../home/IdeaParts", () => ({
  useStartIdea: () => ({ start: api.start, starting: false }),
}));
vi.mock("../home/InterviewFlow", () => ({ InterviewFlow: () => <div>interview flow</div> }));
vi.mock("../home/HubComposerBox", () => ({
  HubComposerBox: (p: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    onSend: () => void;
  }) => (
    <div>
      <textarea aria-label={p.label} value={p.value} onChange={e => p.onChange(e.target.value)} />
      <button onClick={p.onSend}>send</button>
    </div>
  ),
}));
vi.mock("@pages/Roadmap/components/bugReportContext", () => ({
  collectBugReportContext: () => ({}),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const renderIt = () =>
  render(
    <MemoryRouter initialEntries={["/product-hub"]}>
      <Routes>
        <Route path="/product-hub" element={<NewOpportunityButton />} />
      </Routes>
    </MemoryRouter>,
  );

describe("Full Opportunity", () => {
  beforeEach(() => vi.clearAllMocks());

  it("opens a side panel with the opening question, and a reply starts the interview in it", async () => {
    api.send.mockResolvedValue({ capture: { idea: { id: "i-1", state: "not_started" } } });
    renderIt();
    fireEvent.click(screen.getByTestId("full-opportunity"));
    expect(screen.getByTestId("new-opportunity-opening")).toBeTruthy();
    expect(api.send).not.toHaveBeenCalled();
    fireEvent.change(screen.getAllByLabelText("What is the pain or gain?")[0], {
      target: { value: "trainers cannot tell who is stuck" },
    });
    fireEvent.click(screen.getByText("send"));
    await waitFor(() => expect(screen.getByText("interview flow")).toBeTruthy());
    expect(api.send).toHaveBeenCalledWith(
      expect.objectContaining({ words: "trainers cannot tell who is stuck", kind: "opportunity" }),
    );
    expect(api.start).toHaveBeenCalledWith({ id: "i-1", state: "not_started" });
  });
});
