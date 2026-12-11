import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { toast } from "sonner";

import { ROLEPLAY_TEST_MESSAGES as M } from "@constants/reportGeneration";

import { RoleplayTestCard } from "../RoleplayTestCard";

const mockQuery = vi.fn();
const mockRefetch = vi.fn();
const mockStart = vi.fn();

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@ally-ui-mono/ui-shared", () => ({
  Loading: () => <span />,
  Tooltip: ({ children }: any) => <>{children}</>,
}));
// The @constants barrel reads cellTypes from @components at load time.
vi.mock("@components", () => ({
  cellTypes: new Proxy({}, { get: (_t, key) => String(key) }),
  Button: ({ children, onClick, ...props }: any) => (
    <button onClick={onClick} {...props}>
      {children}
    </button>
  ),
}));
vi.mock("@components/types", () => ({ ButtonVariant: { PRIMARY: "primary" } }));
vi.mock("@api", () => ({
  useGetRoleplayTestQuery: () => ({ data: mockQuery(), refetch: mockRefetch }),
  useStartRoleplayTestMutation: () => [
    (args: any) => ({ unwrap: () => mockStart(args) }),
    { isLoading: false },
  ],
}));

const view = (verdict: string, good: number | null, poor: number | null) => ({
  test: {
    testId: "t",
    startedAt: "2026-12-11T10:00:00Z",
    passScore: 60,
    good: { reportId: "g", status: "COMPLETED", score: good },
    poor: { reportId: "p", status: "COMPLETED", score: poor },
    verdict,
  },
});

describe("RoleplayTestCard", () => {
  beforeEach(() => vi.clearAllMocks());

  it("offers the test when the roleplay was never tested", () => {
    mockQuery.mockReturnValue({ test: null });
    render(<RoleplayTestCard scenarioId="7" />);
    expect(screen.getByTestId("roleplay-test-button")).toHaveTextContent(M.BUTTON);
    expect(screen.queryByTestId("roleplay-test-result")).not.toBeInTheDocument();
  });

  it("shows both scores, the pass mark and the verdict", () => {
    mockQuery.mockReturnValue(view("poor_passes", 85, 70));
    render(<RoleplayTestCard scenarioId="7" />);
    const result = screen.getByTestId("roleplay-test-result");
    expect(result).toHaveTextContent("85");
    expect(result).toHaveTextContent("70");
    expect(result).toHaveTextContent(`${M.PASS_MARK}: 60`);
    expect(screen.getByTestId("roleplay-test-verdict")).toHaveTextContent(M.VERDICT.poor_passes);
    expect(screen.getByTestId("roleplay-test-button")).toHaveTextContent(M.RETEST);
  });

  it("disables the button and hides the verdict while running", () => {
    mockQuery.mockReturnValue(view("running", null, null));
    render(<RoleplayTestCard scenarioId="7" />);
    expect(screen.getByTestId("roleplay-test-button")).toBeDisabled();
    expect(screen.getByTestId("roleplay-test-running")).toBeInTheDocument();
    expect(screen.queryByTestId("roleplay-test-verdict")).not.toBeInTheDocument();
  });

  it("disables the button when the roleplay has unsaved changes", () => {
    mockQuery.mockReturnValue({ test: null });
    render(<RoleplayTestCard scenarioId="7" disabledReason="Save first" />);
    expect(screen.getByTestId("roleplay-test-button")).toBeDisabled();
  });

  it("starts a test and refreshes History", async () => {
    mockQuery.mockReturnValue({ test: null });
    mockStart.mockResolvedValue({});
    const onRunsChanged = vi.fn();
    render(<RoleplayTestCard scenarioId="7" onRunsChanged={onRunsChanged} />);
    await userEvent.click(screen.getByTestId("roleplay-test-button"));
    await waitFor(() => expect(onRunsChanged).toHaveBeenCalled());
    expect(mockStart).toHaveBeenCalledWith({ scenarioId: "7" });
    expect(mockRefetch).toHaveBeenCalled();
  });

  it("shows the server's reason when the test cannot start", async () => {
    mockQuery.mockReturnValue({ test: null });
    mockStart.mockRejectedValue({ data: { message: "No behaviours yet" } });
    render(<RoleplayTestCard scenarioId="7" />);
    await userEvent.click(screen.getByTestId("roleplay-test-button"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No behaviours yet"));
  });
});
