import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useGetEmailLogsQuery = vi.fn();
const useGetEmailLogQuery = vi.fn();
vi.mock("@utils", () => ({
  formatDateTime: (d: string) => d,
  formatRelativeTime: (d: string) => d,
  formatTimestamp: (d: string) => d,
}));
vi.mock("@api", () => ({
  useGetEmailLogsQuery: (...args: unknown[]) => useGetEmailLogsQuery(...args),
  useGetEmailLogQuery: (...args: unknown[]) => useGetEmailLogQuery(...args),
}));

import { EmailLogs } from "../EmailLogs";

const row = {
  id: "e-1",
  recipient: "asha@acme.test",
  recipientMasked: false,
  subject: "Your Acme sign-in code",
  type: { key: "login OTP", label: "Sign-in code" },
  status: "bounced",
  reasonCode: "blocked",
  sentAt: "2026-12-30T05:03:11.000Z",
  updatedAt: "2026-12-30T05:03:14.000Z",
};
const response = {
  data: [row],
  total: 60,
  counts: {
    sent: 4,
    delayed: 0,
    delivered: 50,
    failed: 1,
    rejected: 1,
    bounced: 4,
    complained: 0,
  },
  types: [row.type],
  deliveryTrackingConnected: true,
};
const refetch = vi.fn();
const give = (over: object = {}) =>
  useGetEmailLogsQuery.mockReturnValue({
    data: response,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch,
    ...over,
  });
const lastParams = () => useGetEmailLogsQuery.mock.calls.at(-1)![0];

describe("EmailLogs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    give();
    useGetEmailLogQuery.mockReturnValue({
      data: {
        ...row,
        messageId: "m-1",
        events: [
          { status: "sent", occurredAt: row.sentAt, reasonCode: null, detail: null },
          {
            status: "bounced",
            occurredAt: row.updatedAt,
            reasonCode: "blocked",
            detail: "550 5.7.1 refused",
          },
        ],
      },
      isLoading: false,
      isError: false,
      refetch,
    });
  });

  it("lists each email with its status and reason, newest first", () => {
    render(<EmailLogs />);
    const table = screen.getByRole("table", { name: "Emails" });
    expect(within(table).getByText("asha@acme.test")).toBeInTheDocument();
    expect(within(table).getByText("Bounced")).toBeInTheDocument();
    expect(within(table).getByText("Blocked by their mail server")).toBeInTheDocument();
    expect(screen.getByText(/Showing 1–1 of 60/)).toBeInTheDocument();
    expect(lastParams()).toMatchObject({ sortBy: "sentAt", sortOrder: "DESC", offset: 0 });
  });

  it("counts the three ways of not arriving on one tab, and filters by them", () => {
    render(<EmailLogs />);
    const tab = screen.getByRole("tab", { name: /Not delivered/ });
    expect(tab).toHaveTextContent("6");
    fireEvent.click(tab);
    expect(lastParams().statuses).toBe("bounced,failed,rejected");
  });

  it("searches after a pause and goes back to the first page", () => {
    vi.useFakeTimers();
    try {
      render(<EmailLogs />);
      fireEvent.click(screen.getByRole("button", { name: "Next page" }));
      expect(lastParams().offset).toBe(25);
      fireEvent.change(screen.getByLabelText("Search"), { target: { value: " acme " } });
      expect(lastParams().search).toBeUndefined();
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(lastParams()).toMatchObject({ search: "acme", offset: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("sorts by a column and flips it on a second click", () => {
    render(<EmailLogs />);
    const sort = screen.getByRole("button", { name: "Recipient" });
    fireEvent.click(sort);
    expect(lastParams()).toMatchObject({ sortBy: "recipient", sortOrder: "ASC" });
    fireEvent.click(sort);
    expect(lastParams().sortOrder).toBe("DESC");
  });

  it("explains an email and its history, then finds the person's other emails", () => {
    render(<EmailLogs />);
    fireEvent.click(screen.getByText("asha@acme.test"));
    const panel = screen.getByRole("dialog");
    expect(within(panel).getByText(/Ask their IT team to allow emails/)).toBeInTheDocument();
    expect(within(panel).getByText("550 5.7.1 refused")).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: "See all emails to this person" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(lastParams().search).toBe("asha@acme.test");
    expect(lastParams().dateFrom).toBeUndefined();
  });

  it("says when delivery updates are not connected", () => {
    give({ data: { ...response, deliveryTrackingConnected: false } });
    render(<EmailLogs />);
    expect(screen.getByText(/Delivery updates aren’t connected yet/)).toBeInTheDocument();
  });

  it("offers a way out when nothing matches, and when loading fails", () => {
    give({ data: { ...response, data: [], total: 0 } });
    const { unmount } = render(<EmailLogs />);
    fireEvent.click(screen.getByRole("tab", { name: /Delayed/ }));
    expect(screen.getByText("No emails match")).toBeInTheDocument();
    unmount();

    give({ data: undefined, isError: true });
    render(<EmailLogs />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });
});
