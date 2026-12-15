import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockCreate = vi.fn();
const mockRevoke = vi.fn();
const mockKeys = vi.fn();
const mockToolsets = vi.fn();

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAllyMcpToolsetsQuery: () => mockToolsets(),
  useGetAllyMcpKeysQuery: () => mockKeys(),
  useCreateAllyMcpKeyMutation: () => [mockCreate, { isLoading: false }],
  useRevokeAllyMcpKeyMutation: () => [mockRevoke],
}));

import { ConnectClaudeCode } from "../ConnectClaudeCode";

const toolsets = (available: Record<string, boolean>) => ({
  data: {
    toolsets: ["context_library", "product_manual", "roleplay_lab", "blog"].map(id => ({
      id,
      name: id,
      available: available[id] ?? false,
    })),
  },
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
});

describe("ConnectClaudeCode", () => {
  beforeEach(() => {
    mockCreate.mockReset();
    mockRevoke.mockReset();
    mockKeys.mockReturnValue({ data: { keys: [] }, isLoading: false });
    mockToolsets.mockReturnValue(
      toolsets({ context_library: true, product_manual: true, roleplay_lab: true }),
    );
  });

  it("ticks every tool set you can use and disables the rest", () => {
    render(<ConnectClaudeCode />);
    expect(screen.getByLabelText("Context Library")).toBeChecked();
    expect(screen.getByLabelText("Roleplay Lab")).toBeChecked();
    expect(screen.getByLabelText("Blog")).toBeDisabled();
    expect(screen.getByLabelText("Blog")).not.toBeChecked();
    expect(screen.getByText("You don't have access")).toBeInTheDocument();
  });

  it("creates a key with the ticked tool sets and shows it once in the setup line", async () => {
    mockCreate.mockReturnValue({
      unwrap: () => Promise.resolve({ id: "k1", key: "amk_secret" }),
    });
    render(<ConnectClaudeCode />);
    expect(screen.getByText(/<your key>/)).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText("Product Manual"));
    await userEvent.click(screen.getByLabelText("Roleplay Lab: also write to the wisdom store"));
    await userEvent.type(screen.getByLabelText("Key name"), "Cloud");
    await userEvent.click(screen.getByRole("button", { name: "Create key" }));

    expect(mockCreate).toHaveBeenCalledWith({
      label: "Cloud",
      toolsets: ["context_library", "roleplay_lab"],
      labWrite: true,
    });
    expect(await screen.findByText("Your key for Cloud")).toBeInTheDocument();
    expect(screen.getByText(/claude mcp add .* ally .*Bearer amk_secret/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Cloud sessions" }));
    expect(screen.getByText(/ALLY_MCP_KEY=amk_secret/)).toBeInTheDocument();
  });

  it("hides the Lab write option without the Lab and blocks a key with no tools", async () => {
    render(<ConnectClaudeCode />);
    await userEvent.click(screen.getByLabelText("Roleplay Lab"));
    expect(
      screen.queryByLabelText("Roleplay Lab: also write to the wisdom store"),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByLabelText("Context Library"));
    await userEvent.click(screen.getByLabelText("Product Manual"));
    await userEvent.type(screen.getByLabelText("Key name"), "Laptop");
    expect(screen.getByText("Tick at least one tool.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create key" })).toBeDisabled();
  });

  it("says so when you have none of the tool sets", () => {
    mockToolsets.mockReturnValue(toolsets({}));
    render(<ConnectClaudeCode />);
    expect(screen.getByText(/You don't have access to any of the tools/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create key" })).not.toBeInTheDocument();
  });

  it("lists your keys with their tool sets and revokes one", async () => {
    mockKeys.mockReturnValue({
      data: {
        keys: [
          {
            id: "k9",
            label: "Laptop",
            keyPrefix: "amk_abcdef",
            toolsets: ["context_library", "roleplay_lab"],
            labWrite: true,
            lastUsedAt: null,
            createdAt: "2026-12-15T00:00:00.000Z",
          },
        ],
      },
      isLoading: false,
    });
    mockRevoke.mockReturnValue({ unwrap: () => Promise.resolve() });
    render(<ConnectClaudeCode />);
    const keys = screen.getByRole("region", { name: "Your keys" });
    expect(keys).toHaveTextContent("Laptop");
    expect(keys).toHaveTextContent("amk_abcdef…");
    expect(keys).toHaveTextContent("writes to the Lab's wisdom store");
    expect(keys).toHaveTextContent("Never used");

    await userEvent.click(screen.getByRole("button", { name: "Revoke" }));
    expect(mockRevoke).toHaveBeenCalledWith("k9");
  });
});
