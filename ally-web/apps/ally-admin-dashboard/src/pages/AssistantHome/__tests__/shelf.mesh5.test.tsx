import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PartList } from "@components/assistant-workspace/parts/PartListView";

import { MESH5_COPY as C } from "../copy/mesh5";
import { ShelfPanel } from "../ui/ShelfPanel";

const h = vi.hoisted(() => ({
  add: vi.fn(),
  takeBack: vi.fn(),
  preview: null as unknown,
  save: vi.fn(),
  suggest: vi.fn(),
}));

vi.mock("@api", () => ({
  useGetShelfQuery: () => ({
    data: {
      parts: [
        {
          id: "p1",
          scope: "official",
          kind: "list",
          title: "Volunteer shifts",
          description: "Shifts and who booked them.",
          languages: [],
          version: 1,
          labels: { official: true, clinicianReviewed: null, yours: false, testedAt: null },
        },
        {
          id: "y1",
          scope: "account",
          kind: "rule",
          title: "Short answers",
          description: "",
          languages: [],
          version: 1,
          labels: { official: false, clinicianReviewed: null, yours: true, testedAt: null },
        },
        {
          id: "h1",
          scope: "official",
          kind: "helper",
          title: "Translator",
          description: "",
          languages: [],
          version: 1,
          labels: { official: true, clinicianReviewed: null, yours: false, testedAt: null },
        },
      ],
      updates: [],
      waiting: [{ index: 0, title: "Answer in short steps", kind: "rule", addedAt: "x" }],
    },
  }),
  useGetShelfPartQuery: () => ({ data: h.preview, isLoading: false }),
  useAddShelfPartMutation: () => [h.add, { isLoading: false }],
  useTakeBackShelfPartMutation: () => [h.takeBack],
  useGetShelfSavableQuery: () => ({
    data: {
      lists: [{ key: "volunteer_shifts", name: "Volunteer shifts" }],
      session: null,
      rules: ["short_answers"],
      exactAnswers: 0,
    },
  }),
  useSaveShelfPartMutation: () => [h.save, { isLoading: false }],
  useSuggestShelfPartMutation: () => [h.suggest, { isLoading: false }],
}));

const rows = [] as never[];
const places = {
  settings: { mark: null, left: 0 },
  preview: { mark: null, left: 0 },
} as never;

describe("MESH5: + Add from shelf in the part list", () => {
  it("is hidden while the shelf is off", () => {
    render(<PartList rows={rows} places={places} left={0} selected={null} onSelect={vi.fn()} />);
    expect(screen.queryByTestId("part-row-shelf")).toBeNull();
  });

  it("opens the shelf and says what waits for Publish", () => {
    const onOpen = vi.fn();
    render(
      <PartList
        rows={rows}
        places={places}
        left={0}
        selected={null}
        onSelect={vi.fn()}
        shelf={{ onOpen, waiting: 2 }}
      />,
    );
    fireEvent.click(screen.getByTestId("part-row-shelf"));
    expect(onOpen).toHaveBeenCalled();
    expect(screen.getByTestId("part-shelf-waiting").textContent).toBe("2 waiting for Publish");
  });
});

describe("MESH5: the shelf panel", () => {
  beforeEach(() => {
    h.add.mockReset();
    h.preview = {
      part: { id: "p1", title: "Volunteer shifts", kind: "list", version: 1 },
      body: {
        title: "Volunteer shifts",
        description: "Shifts and who booked them.",
        body: {
          kind: "list",
          lists: [
            { key: "volunteer_shifts", name: "Volunteer shifts", fields: [{ label: "Date" }] },
          ],
        },
      },
      clashes: [
        {
          kind: "list",
          key: "volunteer_shifts",
          name: "Volunteer shifts",
          suggested: "volunteer_shifts_2",
        },
      ],
      waitsForPublish: true,
      needsAnswers: false,
    };
  });

  it("lists parts by kind with their labels, never helpers, and what waits", () => {
    render(<ShelfPanel chatbotId="bot-1" onClose={vi.fn()} />);
    expect(screen.getByText("Volunteer shifts")).toBeTruthy();
    expect(screen.getByText(C.panel.official)).toBeTruthy();
    expect(screen.queryByText("Translator")).toBeNull();
    expect(screen.getByText("Answer in short steps")).toBeTruthy();
  });

  it("shows a clash with a new name, and sends the builder's choice", async () => {
    h.add.mockReturnValue({
      unwrap: async () => ({ status: "waiting", title: "Volunteer shifts", useId: "u1" }),
    });
    render(<ShelfPanel chatbotId="bot-1" onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("shelf-part-p1"));
    expect(screen.getByText(C.card.waitsForPublish)).toBeTruthy();
    expect(screen.getByText('You already have a list called "Volunteer shifts".')).toBeTruthy();
    fireEvent.click(screen.getByTestId("shelf-add"));
    await waitFor(() => expect(screen.getByText(C.card.added)).toBeTruthy());
    expect(h.add).toHaveBeenCalledWith({
      chatbotId: "bot-1",
      partId: "p1",
      choices: [{ kind: "list", key: "volunteer_shifts", as: "volunteer_shifts_2" }],
      answers: {},
    });
  });

  it("FX20 D1: says what the bot will be able to do with each list", () => {
    h.preview = {
      ...(h.preview as object),
      abilities: [{ list: "volunteer_shifts", name: "Volunteer shifts", purpose: "fills" }],
    };
    render(<ShelfPanel chatbotId="bot-1" onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("shelf-part-p1"));
    expect(screen.getByTestId("shelf-purpose-volunteer_shifts").textContent).toBe(
      "The bot will be able to add and change entries in Volunteer shifts. You can turn this off in Lists.",
    );
  });

  it("takes a waiting part back", () => {
    render(<ShelfPanel chatbotId="bot-1" onClose={vi.fn()} />);
    fireEvent.click(screen.getByText(C.waiting.takeBack));
    expect(h.takeBack).toHaveBeenCalledWith({ chatbotId: "bot-1", index: 0 });
  });

  it("saves a part of this bot to Your parts, stripped, and says so", async () => {
    h.save.mockReturnValue({
      unwrap: () => Promise.resolve({ part: { id: "new" }, problems: [] }),
    });
    render(<ShelfPanel chatbotId="bot-1" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: C.save.action }));
    await waitFor(() =>
      expect(h.save).toHaveBeenCalledWith({
        chatbotId: "bot-1",
        kind: "list",
        key: "volunteer_shifts",
      }),
    );
    expect(await screen.findByText(C.save.done)).toBeTruthy();
  });

  it("shows why a part can't be saved", async () => {
    h.save.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          part: null,
          problems: [{ path: "", message: "A list needs a column." }],
        }),
    });
    render(<ShelfPanel chatbotId="bot-1" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: C.save.action }));
    expect(await screen.findByText("A list needs a column.")).toBeTruthy();
    expect(screen.getByText(C.save.problem)).toBeTruthy();
  });

  it("suggests one of your own parts to Ally, once", async () => {
    h.suggest.mockReturnValue({ unwrap: () => Promise.resolve({ id: "s1", status: "waiting" }) });
    render(<ShelfPanel chatbotId="bot-1" onClose={vi.fn()} />);
    const row = screen.getByTestId("shelf-yours-y1");
    const button = within(row).getByRole("button", { name: C.save.suggest });
    fireEvent.click(button);
    await waitFor(() =>
      expect(h.suggest).toHaveBeenCalledWith({ chatbotId: "bot-1", partId: "y1" }),
    );
    expect(await screen.findByText(C.save.suggested)).toBeTruthy();
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
