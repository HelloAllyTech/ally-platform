import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";

import { ReportBugModal } from "../ReportBugModal";

const mockCreateBugReport = vi.fn();
const mockToastSuccess = vi.fn();

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useCreateRoadmapBugReportMutation: () => [mockCreateBugReport],
}));

vi.mock("sonner", () => ({
  toast: {
    success: (message: string, options?: unknown) => mockToastSuccess(message, options),
    error: vi.fn(),
  },
}));

const REPORT = "Vote button saved 0 votes silently after I clicked it twice";

const renderModal = (onClose = vi.fn(), onSeeReports?: () => void) =>
  render(
    <MemoryRouter initialEntries={["/roadmap/i/OPP-0614?tab=plan"]}>
      <ReportBugModal onClose={onClose} onSeeReports={onSeeReports} />
    </MemoryRouter>,
  );

const describeIt = (text = REPORT) =>
  fireEvent.change(screen.getByLabelText(/what were you trying to do/i), {
    target: { value: text },
  });

describe("ReportBugModal — the consumer's one-box form, opened from admin", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("asks one thing only — no expectation, place, steps, timing, severity or codebase", () => {
    renderModal();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: /add details/i })).toBeNull();
    expect(screen.getByTestId("bug-report-form-full-screen")).toBeInTheDocument();
  });

  it("sends as soon as anything is typed, with silently captured context, then toasts and closes", async () => {
    mockCreateBugReport.mockReturnValue({
      unwrap: () => Promise.resolve({ id: "finding-1", stage: "new" }),
    });
    const onClose = vi.fn();
    renderModal(onClose);

    const send = screen.getByRole("button", { name: /submit bug report/i });
    expect(send).toBeDisabled();
    describeIt("broken");
    expect(send).toBeEnabled();
    describeIt();
    fireEvent.click(send);

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(mockToastSuccess).toHaveBeenCalledTimes(1);

    const [body] = mockCreateBugReport.mock.calls[0];
    expect(body.description).toBe(REPORT);
    expect(body).not.toHaveProperty("repo");
    // The query string is part of the captured screen: on the roadmap the open tab lives there.
    expect(body.context.screen).toBe("/roadmap/i/OPP-0614?tab=plan");
    expect(typeof body.context.clientTimestamp).toBe("string");
    expect(Object.keys(body.context).sort()).toEqual(
      expect.arrayContaining(["clientTimestamp", "screen"]),
    );
    expect(body.context).not.toHaveProperty("expected");
    expect(body.context).not.toHaveProperty("surface");
  });

  it("the toast says only what is true: queued, or saved and on its way (US-12)", async () => {
    const send = async (queued: boolean | undefined) => {
      mockToastSuccess.mockClear();
      mockCreateBugReport.mockReturnValue({
        unwrap: () => Promise.resolve({ id: "x", stage: "new", queued }),
      });
      const { unmount } = renderModal(vi.fn(), vi.fn());
      describeIt();
      fireEvent.click(screen.getByRole("button", { name: /submit bug report/i }));
      await waitFor(() => expect(mockToastSuccess).toHaveBeenCalledTimes(1));
      const call = mockToastSuccess.mock.calls[0];
      unmount();
      return call;
    };
    const queued = await send(true);
    expect(queued[0]).toBe(en.roadmapV2.newIdea.bugReportedQueued);
    expect(queued[0]).not.toMatch(/get back to you/i);
    const saved = await send(false);
    expect(saved[0]).toBe(en.roadmapV2.newIdea.bugReportedSaved);
    // An older server that does not say is treated as queued, as before.
    expect((await send(undefined))[0]).toBe(en.roadmapV2.newIdea.bugReportedQueued);
    // The toast points at where the status lives.
    expect(saved[1]).toMatchObject({
      action: { label: en.roadmapV2.newIdea.seeStatus },
    });
  });

  it("shows the throttle message rather than the generic one on a 429", async () => {
    mockCreateBugReport.mockReturnValue({
      unwrap: () => Promise.reject({ status: 429, data: { statusCode: 429 } }),
    });
    renderModal();
    describeIt();
    fireEvent.click(screen.getByRole("button", { name: /submit bug report/i }));

    expect(await screen.findByText(/submitted a few reports recently/i)).toBeInTheDocument();
    expect(mockToastSuccess).not.toHaveBeenCalled();
  });

  it("keeps the form open on any other failure so the typed report is not lost", async () => {
    mockCreateBugReport.mockReturnValue({ unwrap: () => Promise.reject({ status: 500 }) });
    const onClose = vi.fn();
    renderModal(onClose);
    describeIt();
    fireEvent.click(screen.getByRole("button", { name: /submit bug report/i }));

    expect(await screen.findByText(/something went wrong sending that/i)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/what were you trying to do/i)).toHaveValue(REPORT);
  });
});
