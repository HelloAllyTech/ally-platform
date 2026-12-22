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
vi.mock("@api/productHubIdeas", () => ({
  useDeleteHubIdeaMutation: () => [() => ({ unwrap: () => Promise.resolve() })],
}));
vi.mock("../HubControls", () => ({
  Modal: (p: {
    open: boolean;
    modalHeading: string;
    primaryButtonText: string;
    onRequestSubmit: () => void;
    children: React.ReactNode;
  }) =>
    p.open ? (
      <div role="alertdialog" aria-label={p.modalHeading}>
        {p.children}
        <button onClick={p.onRequestSubmit}>{p.primaryButtonText}</button>
      </div>
    ) : null,
  TextArea: (p: {
    labelText: string;
    value: string;
    onChange: React.ChangeEventHandler<HTMLTextAreaElement>;
  }) => <textarea aria-label={p.labelText} value={p.value} onChange={p.onChange} />,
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
    fireEvent.click(screen.getByTestId("new-opportunity-next"));
    await waitFor(() => expect(screen.getByText("interview flow")).toBeTruthy());
    expect(api.send).toHaveBeenCalledWith(
      expect.objectContaining({ words: "trainers cannot tell who is stuck", kind: "opportunity" }),
    );
    expect(api.start).toHaveBeenCalledWith({ id: "i-1", state: "not_started" });
  });

  it("warns before closing with words typed, and keeps the panel if they stay", () => {
    renderIt();
    fireEvent.click(screen.getByTestId("full-opportunity"));
    fireEvent.click(screen.getByTestId("new-opportunity-close"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByTestId("new-opportunity")).toBeNull();

    fireEvent.click(screen.getByTestId("full-opportunity"));
    fireEvent.change(screen.getAllByLabelText("What is the pain or gain?")[0], {
      target: { value: "half a thought" },
    });
    fireEvent.click(screen.getByTestId("new-opportunity-close"));
    expect(screen.getByRole("alertdialog", { name: "Leave this interview?" })).toBeTruthy();
    expect(screen.getByTestId("new-opportunity")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close and lose progress" }));
    expect(screen.queryByTestId("new-opportunity")).toBeNull();
  });
});
