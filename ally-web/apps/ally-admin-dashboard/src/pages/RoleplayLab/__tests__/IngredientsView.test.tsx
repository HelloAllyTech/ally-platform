import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockIngredients = vi.fn();

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabIngredientsQuery: () => mockIngredients(),
}));

import { IngredientsView } from "../IngredientsView";

const ingredient = (overrides: Record<string, unknown>) => ({
  id: "x",
  scope: "recipe",
  version: "1.0.0",
  review: null,
  source: [],
  usedBy: [],
  doc: "A doc.",
  ...overrides,
});

const catalog = {
  groups: [
    { key: "skills", title: "Skills", summary: "What a roleplay trains." },
    { key: "safety", title: "Safety", summary: "Risk and guardrails." },
    { key: "story", title: "Story", summary: "What happens in the call." },
  ],
  ingredients: [
    ingredient({
      code: "ING-001",
      name: "Skills vocabulary",
      group: "skills",
      status: "ready",
      summary: "One list of skills.",
      source: ["ally-ai-learn/app/ingredients/skills.py"],
      usedBy: [
        { code: "LAB-001", title: "Priya", pinned: "1.0.0", problem: null },
        {
          code: "LAB-002",
          title: "Arjun",
          pinned: "0.9.0",
          problem: "Replay the roleplay against it, then move the pin.",
        },
      ],
      doc: "Every roleplay uses the same words.\n\n## Skills\n\n| Key | Skill |\n|---|---|\n| `validation` | Validation |\n",
    }),
    ingredient({
      code: "ING-010",
      name: "Risk ladder",
      group: "safety",
      status: "draft",
      version: "0.1.0",
      summary: "One shared ladder of risk.",
      review: "the clinical team, for every rung.",
    }),
    ingredient({
      code: "ING-018",
      name: "Roleplay contract",
      group: "story",
      status: "ready",
      scope: "lab",
      summary: "The manifest every roleplay declares.",
      usedBy: [{ code: "LAB-001", title: "Priya", pinned: null, problem: null }],
    }),
    ingredient({
      code: "ING-008",
      name: "Director",
      group: "story",
      status: "planned",
      version: null,
      summary: "Keeps a longer story moving.",
    }),
  ],
};

const props = (overrides: Record<string, unknown> = {}) => ({
  open: null,
  forRoleplay: "",
  onOpen: vi.fn(),
  onBack: vi.fn(),
  onShowAll: vi.fn(),
  ...overrides,
});

describe("IngredientsView", () => {
  beforeEach(() => {
    mockIngredients.mockReturnValue({
      data: catalog,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
  });

  it("lists every ingredient under its group, with its status", () => {
    render(<IngredientsView {...props()} />);
    const skills = screen.getByRole("region", { name: "Skills" });
    const card = within(skills).getByRole("button", { name: "Read ING-001, Skills vocabulary" });
    expect(within(card).getByText("Ready")).toBeInTheDocument();
    expect(within(card).getByText("Used by 2 roleplays")).toBeInTheDocument();
    const safety = screen.getByRole("region", { name: "Safety" });
    expect(within(safety).getByText("Draft")).toBeInTheDocument();
    expect(within(safety).getByText("Needs review")).toBeInTheDocument();
    expect(screen.getByText("Planned")).toBeInTheDocument();
    expect(screen.getByText(/Planned: described, and built once/)).toBeInTheDocument();
  });

  it("opens an ingredient from its card", async () => {
    const onOpen = vi.fn();
    render(<IngredientsView {...props({ onOpen })} />);
    await userEvent.click(screen.getByRole("button", { name: "Read ING-008, Director" }));
    expect(onOpen).toHaveBeenCalledWith("ING-008");
  });

  it("shows only one status when asked, and says when nothing matches", async () => {
    render(<IngredientsView {...props()} />);
    await pickOption(screen.getByRole("combobox", { name: "Show" }), "Only draft");
    expect(screen.getByRole("button", { name: /ING-010/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ING-001/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Skills" })).not.toBeInTheDocument();
  });

  it("shows what one roleplay is built from, with a way back to all", async () => {
    const onShowAll = vi.fn();
    render(<IngredientsView {...props({ forRoleplay: "LAB-001", onShowAll })} />);
    expect(screen.getByText(/Showing the ingredients LAB-001 is built from/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ING-001/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ING-010/ })).not.toBeInTheDocument();
    // The Lab's own ingredients come with every roleplay, so they are not "picked".
    expect(screen.queryByRole("button", { name: /ING-018/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(onShowAll).toHaveBeenCalled();
  });

  it("says when no ingredient matches", () => {
    render(<IngredientsView {...props({ forRoleplay: "LAB-404" })} />);
    expect(screen.getByText("No ingredients match.")).toBeInTheDocument();
  });

  it("reads an ingredient: its doc, who uses it, and where it lives", async () => {
    const onBack = vi.fn();
    render(<IngredientsView {...props({ open: "ING-001", onBack })} />);
    const page = screen.getByRole("article", { name: "Skills vocabulary" });
    expect(within(page).getByRole("button", { name: "Copy ING-001" })).toBeInTheDocument();
    expect(within(page).getByText("Every roleplay uses the same words.")).toBeInTheDocument();
    expect(within(page).getByRole("heading", { name: "Skills" })).toBeInTheDocument();
    expect(within(page).getByRole("cell", { name: "Validation" })).toBeInTheDocument();
    expect(within(page).getByText("1.0.0")).toBeInTheDocument();
    expect(within(page).getByText("· pinned 1.0.0")).toBeInTheDocument();
    expect(within(page).getByText(/Replay the roleplay against it/)).toBeInTheDocument();
    expect(within(page).getByText("A roleplay picks it and pins a version")).toBeInTheDocument();
    expect(within(page).getByText("ally-ai-learn/app/ingredients/skills.py")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "All ingredients" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("says what review an ingredient waits on, and when nothing is built yet", () => {
    const { unmount } = render(<IngredientsView {...props({ open: "ING-010" })} />);
    expect(
      screen.getByText("Needs review by the clinical team, for every rung."),
    ).toBeInTheDocument();
    expect(screen.getByText("No roleplay uses it yet.")).toBeInTheDocument();
    unmount();
    render(<IngredientsView {...props({ open: "ING-008" })} />);
    expect(screen.getByText("Not built yet")).toBeInTheDocument();
  });

  it("says when there is no such ingredient", () => {
    render(<IngredientsView {...props({ open: "ING-999" })} />);
    expect(screen.getByRole("alert")).toHaveTextContent("There's no ingredient called ING-999.");
  });

  it("says while loading, and offers a retry when loading failed", async () => {
    mockIngredients.mockReturnValue({ isLoading: true });
    const { unmount } = render(<IngredientsView {...props()} />);
    expect(screen.getByText("Loading ingredients…")).toBeInTheDocument();
    unmount();

    const refetch = vi.fn();
    mockIngredients.mockReturnValue({ isLoading: false, isError: true, refetch });
    render(<IngredientsView {...props()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The ingredients didn't load.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });
});
