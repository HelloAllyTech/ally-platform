import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockCreate = vi.fn();
const mockRevoke = vi.fn();
const mockKeys = vi.fn();

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabAgentKeysQuery: () => mockKeys(),
  useCreateRoleplayLabAgentKeyMutation: () => [mockCreate, { isLoading: false }],
  useRevokeRoleplayLabAgentKeyMutation: () => [mockRevoke],
}));

import { ConnectClaudeCode } from "../ConnectClaudeCode";

describe("ConnectClaudeCode", () => {
  beforeEach(() => {
    mockCreate.mockReset();
    mockRevoke.mockReset();
    mockKeys.mockReturnValue({ data: { keys: [] }, isLoading: false });
  });

  it("shows a new key once and puts it in the command", async () => {
    mockCreate.mockReturnValue({ unwrap: () => Promise.resolve({ id: "k1", key: "rlk_secret" }) });
    render(<ConnectClaudeCode />);
    expect(screen.getByText(/<your key>/)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Key name"), "Laptop");
    await userEvent.click(screen.getByRole("button", { name: "Create key" }));

    expect(mockCreate).toHaveBeenCalledWith({ label: "Laptop" });
    expect(await screen.findByText("Your key for Laptop")).toBeInTheDocument();
    expect(
      screen.getByText(/claude mcp add .* roleplay-lab .*Bearer rlk_secret/),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "In ally-platform" }));
    expect(screen.getByText(/ALLY_ROLEPLAY_LAB_KEY=rlk_secret/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByText(/rlk_secret/)).not.toBeInTheDocument();
  });

  it("makes a key that can write to the wisdom store only when asked", async () => {
    mockCreate.mockReturnValue({
      unwrap: () => Promise.resolve({ id: "k1", key: "rlk_w", scope: "write" }),
    });
    render(<ConnectClaudeCode />);
    await userEvent.type(screen.getByLabelText("Key name"), "Ledger");
    await userEvent.click(screen.getByLabelText("Can also write to the wisdom store"));
    await userEvent.click(screen.getByRole("button", { name: "Create key" }));
    expect(mockCreate).toHaveBeenCalledWith({ label: "Ledger", scope: "write" });
  });

  it("lists keys and revokes a live one", async () => {
    mockRevoke.mockReturnValue({ unwrap: () => Promise.resolve() });
    mockKeys.mockReturnValue({
      data: {
        keys: [
          {
            id: "k1",
            label: "Laptop",
            keyPrefix: "rlk_abcdef",
            lastUsedAt: null,
            revokedAt: null,
            createdAt: "2026-12-01T00:00:00.000Z",
            owner: { id: 7, name: "Asha" },
          },
          {
            id: "k2",
            label: "Old",
            keyPrefix: "rlk_zzzzzz",
            lastUsedAt: null,
            revokedAt: "2026-12-02T00:00:00.000Z",
            createdAt: "2026-11-01T00:00:00.000Z",
            owner: null,
          },
        ],
      },
      isLoading: false,
    });
    render(<ConnectClaudeCode />);
    expect(screen.getByText(/rlk_abcdef… · Asha · Never used/)).toBeInTheDocument();
    expect(screen.getByText("Revoked")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Revoke" }));
    expect(mockRevoke).toHaveBeenCalledWith("k1");
  });
});
