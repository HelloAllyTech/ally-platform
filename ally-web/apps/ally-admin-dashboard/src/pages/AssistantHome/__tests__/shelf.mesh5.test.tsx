import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PartList } from "@components/assistant-workspace/parts/PartListView";

import { MESH5_COPY as C } from "../copy/mesh5";
import { ShelfPanel } from "../ui/ShelfPanel";

const h = vi.hoisted(() => ({
  add: vi.fn(),
  takeBack: vi.fn(),
  preview: null as unknown,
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

  it("takes a waiting part back", () => {
    render(<ShelfPanel chatbotId="bot-1" onClose={vi.fn()} />);
    fireEvent.click(screen.getByText(C.waiting.takeBack));
    expect(h.takeBack).toHaveBeenCalledWith({ chatbotId: "bot-1", index: 0 });
  });
});
