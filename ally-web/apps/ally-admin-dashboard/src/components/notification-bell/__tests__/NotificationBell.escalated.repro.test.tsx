import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({ list: vi.fn(), unread: vi.fn(), read: vi.fn(), readAll: vi.fn() }));

vi.mock(
  "@ally-ui-mono/ui-shared",
  async () => (await import("../../ally-guide/__tests__/uiSharedFakes")).uiSharedFakes,
);
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetNotificationsQuery: () => h.list(),
  useGetUnreadNotificationCountQuery: () => h.unread(),
  useMarkNotificationReadMutation: () => [h.read],
  useMarkAllNotificationsReadMutation: () => [h.readAll, { isLoading: false }],
}));

/* eslint-disable import/first */
import { NotificationBell } from "../NotificationBell";
/* eslint-enable import/first */

const N = (over: Record<string, unknown> = {}) => ({
  id: "n1",
  type: "DEBRIEF_TEAM_ALERT",
  title: "Urgent item overdue",
  body: "A flag on an important moment has waited past the deadline.",
  data: { screen: "DebriefConsole", runId: "run-7" },
  readAt: null,
  createdAt: "2026-11-12T10:00:00Z",
  ...over,
});

const Where = () => {
  const l = useLocation();
  return <div data-testid="where">{`${l.pathname}${l.search}`}</div>;
};

beforeEach(() => {
  vi.clearAllMocks();
  h.unread.mockReturnValue({ data: { count: 1 } });
  h.list.mockReturnValue({
    data: {
      count: 1,
      data: [N({ data: { screen: "DebriefConsole" } })],
    },
    isLoading: false,
    isError: false,
  });
  h.read.mockReturnValue(Promise.resolve());
  h.readAll.mockReturnValue(Promise.resolve());
});

describe("NotificationBell escalated debrief notifications", () => {
  it("opens generic debrief console alerts on the escalated queue", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<NotificationBell />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Notifications, 1 unread" }));
    fireEvent.click(screen.getByTestId("notification-item"));

    expect(h.read).toHaveBeenCalledWith("n1");
    await waitFor(() =>
      expect(screen.getByTestId("where")).toHaveTextContent("/debriefs?cat=escalated"),
    );
  });
});
