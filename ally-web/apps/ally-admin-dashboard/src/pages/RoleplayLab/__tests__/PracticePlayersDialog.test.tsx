import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockStart = vi.fn();
let mockStarting = false;

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useStartRoleplayLabPracticeRunsMutation: () => [mockStart, { isLoading: mockStarting }],
}));

import { RoleplayCard } from "../RoleplayCard";

const roleplay = {
  id: "arjun-laid-off",
  code: "LAB-002",
  version: "0.1.0",
  title: "Arjun, laid off",
  summary: "Arjun, 34, lost his job this morning.",
  trains: ["reflective_listening"],
  languages: ["en"],
  cast: [{ name: "Actor", role: "Speaks as Arjun.", lane: "hot" as const }],
  budgets: { first_audio_p95_s: 2.5, model_calls_per_learner_turn: 3 },
};

const PLAYERS = [
  { key: "listener", name: "The listener", style: "Asks open questions and reflects back." },
  { key: "warms-up", name: "Warms up slowly", style: "Starts flat, then warms up." },
  { key: "fixer", name: "The fixer", style: "Jumps to solutions." },
  { key: "rusher", name: "The rusher", style: "Hurries through the call." },
  { key: "judge", name: "The judge", style: "Tells the caller what they did wrong." },
];

const renderCard = (practicePlayers = PLAYERS) =>
  render(
    <RoleplayCard
      roleplay={roleplay}
      disabled={false}
      practicePlayers={practicePlayers}
      onPlay={vi.fn()}
      onSeeRuns={vi.fn()}
      onSeeIngredients={vi.fn()}
    />,
  );

const openDialog = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Practice players" }));
  return screen.getByRole("dialog", { name: "Run practice players" });
};

const started = (refs: string[]) => ({
  unwrap: () =>
    Promise.resolve({
      runs: refs.map((runRef, i) => ({ runId: `id-${i}`, runRef, player: "listener" })),
      usedToday: refs.length,
      dailyLimit: 60,
    }),
});

describe("Practice players dialog", () => {
  beforeEach(() => {
    mockStart.mockReset();
    mockStarting = false;
  });

  it("is not offered when the catalog has no practice players", () => {
    renderCard([]);
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Practice players" })).not.toBeInTheDocument();
  });

  it("opens with every player and its style, The listener and The fixer ticked, one run each", async () => {
    renderCard();
    await openDialog();

    expect(screen.getByText(/AI counselors play this roleplay by text/)).toBeInTheDocument();
    expect(screen.getByText("Jumps to solutions.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "The listener" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "The fixer" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Warms up slowly" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "The rusher" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "The judge" })).not.toBeChecked();
    expect(screen.getByLabelText("Runs each")).toHaveValue("1");
  });

  it("starts the ticked players, in the catalog's order, with the runs each chosen", async () => {
    mockStart.mockReturnValue(started(["LAB-002-R14", "LAB-002-R15", "LAB-002-R16"]));
    renderCard();
    await openDialog();

    await userEvent.click(screen.getByRole("checkbox", { name: "The fixer" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "The judge" }));
    await userEvent.selectOptions(screen.getByLabelText("Runs each"), "2");
    await userEvent.click(screen.getByRole("button", { name: "Start" }));

    expect(mockStart).toHaveBeenCalledWith({
      roleplayId: "arjun-laid-off",
      players: ["listener", "judge"],
      runsEach: 2,
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Started 3 practice runs (LAB-002-R14, LAB-002-R15, LAB-002-R16). They appear under Runs as they finish, marked Practice.",
    );
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("says one run in the singular", async () => {
    mockStart.mockReturnValue(started(["LAB-002-R14"]));
    renderCard();
    await openDialog();
    await userEvent.click(screen.getByRole("checkbox", { name: "The fixer" }));
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Started 1 practice run (LAB-002-R14).",
    );
  });

  it.each([
    [429, "60 practice runs a day is the Lab's limit; 0 are left today."],
    [503, "Practice players are busy; try again in a few minutes."],
  ])("shows the server's message on %i and keeps the choices", async (status, message) => {
    mockStart.mockReturnValue({ unwrap: () => Promise.reject({ status, data: { message } }) });
    renderCard();
    await openDialog();
    await userEvent.click(screen.getByRole("button", { name: "Start" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("checkbox", { name: "The listener" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
  });

  it("shows a plain message for any other failure", async () => {
    mockStart.mockReturnValue({
      unwrap: () => Promise.reject({ status: 400, data: { message: ["players.0 is invalid"] } }),
    });
    renderCard();
    await openDialog();
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The practice runs didn't start. Try again.",
    );
  });

  it("asks for a player before starting", async () => {
    renderCard();
    await openDialog();
    await userEvent.click(screen.getByRole("checkbox", { name: "The listener" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "The fixer" }));
    await userEvent.click(screen.getByRole("button", { name: "Start" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Tick at least one player.");
    expect(mockStart).not.toHaveBeenCalled();
  });

  it("reads Starting… while waiting", async () => {
    mockStarting = true;
    renderCard();
    await openDialog();
    expect(screen.getByRole("button", { name: "Starting…" })).toBeDisabled();
  });

  it("closes on Cancel without starting anything", async () => {
    renderCard();
    await openDialog();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockStart).not.toHaveBeenCalled();
  });
});
