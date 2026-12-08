import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Reads return what the test sets; writes are recorded.
const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    ideas: [] as { state: string }[],
    listCalls: [] as (string | null)[],
    listFailed: { current: false },
    summaries: [] as unknown[],
    capture: mutation(),
    edit: mutation(),
    action: mutation(),
    link: mutation(),
    unlink: mutation(),
    dictate: mutation(),
  };
});

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
}));
vi.mock("@api/productHubIdeas", () => ({
  HUB_IDEA_STATES: ["not_started", "in_interview", "opportunity", "closed"],
  useGetHubIdeasQuery: (state: string | null) => {
    api.listCalls.push(state);
    return {
      currentData: api.listFailed.current
        ? undefined
        : api.ideas.filter(i => state === null || i.state === state),
      isFetching: false,
      isError: api.listFailed.current,
      refetch: vi.fn(),
    };
  },
  useGetHubIdeaOptionsQuery: () => ({
    data: {
      types: [
        { id: "t-feature", key: "feature", name: "Feature" },
        { id: "t-bug", key: "bug", name: "Bug" },
      ],
      areas: ["Courses › Assessments"],
    },
  }),
  useGetHubIdeaQuery: () => ({ data: undefined, isLoading: true }),
  useCaptureHubIdeaMutation: api.capture.hook,
  useEditHubIdeaMutation: api.edit.hook,
  useHubIdeaActionMutation: api.action.hook,
  useLinkHubIdeaMutation: api.link.hook,
  useUnlinkHubIdeaMutation: api.unlink.hook,
  useHubDictateMutation: api.dictate.hook,
}));
// Chunk 05: My ideas reads "n of m locked" per idea with pieces.
vi.mock("@api/productHubPieces", () => ({
  useGetHubPieceSummariesQuery: () => ({ data: api.summaries }),
}));
// The shared mic: a button that "hears" fixed words, and records the transport it was given.
const mic = vi.hoisted(() => ({ transport: null as unknown }));
vi.mock("@pages/Roadmap/components/DictationButton", () => ({
  DictationButton: ({
    onText,
    transport,
  }: {
    onText: (t: string) => void;
    transport?: unknown;
  }) => {
    mic.transport = transport;
    return (
      <button type="button" onClick={() => onText("quiz scores for funders")}>
        Dictate
      </button>
    );
  },
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { HubHome } = await import("../home/HubHome");
const { HubWorkspace } = await import("../home/HubWorkspace");

const resolved = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });
const rejected = (error: unknown) => ({ unwrap: () => Promise.reject(error) });

const idea = (over: Record<string, unknown> = {}) => ({
  id: "i-1",
  state: "not_started",
  title: "Quiz scores for funder reports",
  words: "Trainers keep asking how to get quiz scores out for funder reports",
  source: "typed",
  type: { id: "t-feature", key: "feature", name: "Feature" },
  area: "Courses › Assessments",
  readyForInterviewAt: null,
  createdAt: "2026-12-07T09:00:00Z",
  updatedAt: "2026-12-07T09:00:00Z",
  ...over,
});

const understood = {
  called: true,
  skipped: null,
  title: true,
  type: true,
  area: true,
};

// Home as the Hub shows it: the Ideas workspace, My ideas beside the capture box.
const renderHome = () =>
  render(
    <MemoryRouter initialEntries={["/product-hub"]}>
      <Routes>
        <Route path="/product-hub" element={<HubWorkspace />}>
          <Route index element={<HubHome />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

const box = () => screen.getByLabelText("Your idea or pain point") as HTMLTextAreaElement;

beforeEach(() => {
  vi.clearAllMocks();
  api.ideas = [];
  api.listCalls = [];
  api.listFailed.current = false;
  api.summaries = [];
});

describe("Hub Home", () => {
  it("shows an empty My ideas that says what will be there, and no My notes (HP10)", () => {
    renderHome();
    expect(
      within(screen.getByTestId("my-ideas")).getByText(/Ideas you capture will be listed here/),
    ).toBeTruthy();
    expect(screen.queryByTestId("my-notes")).toBeNull();
    expect(screen.queryByText(/note/i)).toBeNull();
  });

  it("ignores a blank message", () => {
    renderHome();
    fireEvent.change(box(), { target: { value: "   " } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(api.capture.fn).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("sends what was typed and shows what was understood, with similar ideas", async () => {
    api.capture.fn.mockReturnValue(
      resolved({
        idea: idea(),
        understood,
        similar: [
          {
            id: "n-9",
            state: "not_started",
            title: "Quarterly funder report is built by hand",
            ownerName: "Priya Shah",
            mine: false,
            createdAt: "2026-12-02T09:00:00Z",
            linked: false,
          },
        ],
      }),
    );
    renderHome();
    fireEvent.change(box(), { target: { value: "  Trainers keep asking about quiz scores " } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const card = await screen.findByTestId("understood-card");
    expect(api.capture.fn).toHaveBeenCalledWith({
      words: "Trainers keep asking about quiz scores",
      source: "typed",
    });
    expect(
      within(card).getByText(/Here's what I understood: I've saved it as an idea/),
    ).toBeTruthy();
    expect(within(card).getByTestId("idea-title").textContent).toBe(
      "Quiz scores for funder reports",
    );
    expect((within(card).getByLabelText("Type") as HTMLSelectElement).value).toBe("t-feature");
    expect(within(card).getByText("Courses › Assessments")).toBeTruthy();
    expect(within(card).getByText(/Priya Shah had a similar idea on 2 Dec/)).toBeTruthy();
    expect(box().value).toBe("");

    api.link.fn.mockReturnValue(resolved(undefined));
    fireEvent.click(within(card).getByRole("button", { name: "Link it as evidence" }));
    await waitFor(() => expect(api.link.fn).toHaveBeenCalledWith({ id: "i-1", linkedId: "n-9" }));
    expect(await within(card).findByText("Linked as evidence")).toBeTruthy();
  });

  it("dismisses a similar idea as not related without storing anything", async () => {
    api.capture.fn.mockReturnValue(
      resolved({
        idea: idea(),
        understood,
        similar: [
          {
            id: "n-9",
            state: "not_started",
            title: "Close",
            ownerName: null,
            mine: true,
            createdAt: "2026-12-02T09:00:00Z",
            linked: false,
          },
        ],
      }),
    );
    renderHome();
    fireEvent.change(box(), { target: { value: "quiz scores" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const card = await screen.findByTestId("understood-card");
    fireEvent.click(within(card).getByRole("button", { name: "Not related" }));
    expect(within(card).queryByTestId("similar-ideas")).toBeNull();
    expect(api.link.fn).not.toHaveBeenCalled();
  });

  it("says so plainly when nothing was understood, and asks for a type", async () => {
    api.capture.fn.mockReturnValue(
      resolved({
        idea: idea({ title: "Trainers keep asking about quiz…", type: null, area: null }),
        understood: { called: true, skipped: "failed", title: false, type: false, area: false },
        similar: [],
      }),
    );
    renderHome();
    fireEvent.change(box(), { target: { value: "Trainers keep asking about quiz scores" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const card = await screen.findByTestId("understood-card");
    expect(within(card).getByText(/I saved it, but couldn't read it just now/)).toBeTruthy();
    expect((within(card).getByLabelText("Type") as HTMLSelectElement).value).toBe("");
    expect(within(card).getByText("No area yet")).toBeTruthy();

    api.edit.fn.mockReturnValue(
      resolved(idea({ type: { id: "t-bug", key: "bug", name: "Bug" }, area: null })),
    );
    fireEvent.change(within(card).getByLabelText("Type"), { target: { value: "t-bug" } });
    await waitFor(() => expect(api.edit.fn).toHaveBeenCalledWith({ id: "i-1", typeId: "t-bug" }));
  });

  it("keeps the words in the box when sending fails", async () => {
    api.capture.fn.mockReturnValue(rejected({ status: 500 }));
    renderHome();
    fireEvent.change(box(), { target: { value: "keep me" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Couldn't save that. Your words are still in the box. Try again.",
      ),
    );
    expect(box().value).toBe("keep me");
  });

  it("puts spoken words in the box, editable, and sends them as spoken", async () => {
    api.capture.fn.mockReturnValue(
      resolved({ idea: idea({ source: "spoken" }), understood, similar: [] }),
    );
    renderHome();
    // The Hub mic sends clips to the Hub's own route, not the Roadmap's.
    expect(typeof mic.transport).toBe("function");
    api.dictate.fn.mockReturnValue(resolved({ text: "hi", durationMs: 1 }));
    await (mic.transport as (f: FormData) => Promise<unknown>)(new FormData());
    expect(api.dictate.fn).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Dictate" }));
    expect(box().value).toBe("quiz scores for funders");
    expect(api.capture.fn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(api.capture.fn).toHaveBeenCalledWith({
        words: "quiz scores for funders",
        source: "spoken",
      }),
    );
  });

  it("saves it for later: nothing is called, and it says where it is (HP10)", async () => {
    api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
    renderHome();
    fireEvent.change(box(), { target: { value: "quiz scores" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const card = await screen.findByTestId("understood-card");
    fireEvent.click(within(card).getByRole("button", { name: "Save it for later" }));
    expect(api.action.fn).not.toHaveBeenCalled();
    expect((await within(card).findByRole("status")).textContent).toMatch(
      /It's in My ideas as Not started/,
    );
    expect(within(card).queryByRole("button", { name: "Start the interview now" })).toBeNull();
  });

  it("starts the interview now: moves it to In interview and says interviews come soon", async () => {
    api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
    api.action.fn.mockReturnValue(
      resolved(idea({ state: "in_interview", readyForInterviewAt: "2026-12-07T10:00:00Z" })),
    );
    renderHome();
    fireEvent.change(box(), { target: { value: "quiz scores" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const card = await screen.findByTestId("understood-card");
    fireEvent.click(within(card).getByRole("button", { name: "Start the interview now" }));
    await waitFor(() =>
      expect(api.action.fn).toHaveBeenCalledWith({ id: "i-1", action: "start-interview" }),
    );
    expect((await within(card).findByRole("status")).textContent).toMatch(/Interviews come soon/);
    expect(within(card).queryByRole("button", { name: "Start the interview now" })).toBeNull();
  });

  it("refuses an empty title", async () => {
    api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
    renderHome();
    fireEvent.change(box(), { target: { value: "quiz scores" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const card = await screen.findByTestId("understood-card");
    fireEvent.click(within(card).getByRole("button", { name: "Change title" }));
    fireEvent.change(within(card).getByLabelText("Title"), { target: { value: "  " } });
    fireEvent.click(within(card).getByRole("button", { name: "Save" }));
    expect(toast.error).toHaveBeenCalledWith("A title can't be empty.");
    expect(api.edit.fn).not.toHaveBeenCalled();
  });

  it("lists every idea with its state, and filters My ideas by state", () => {
    api.ideas = [
      idea({ state: "in_interview" }),
      idea({ id: "i-2", title: "Second", type: null, area: null }),
      idea({ id: "i-3", title: "Old declined work", state: "closed" }),
    ];
    renderHome();
    const ideas = screen.getByTestId("my-ideas");
    expect(
      within(ideas)
        .getByRole("link", { name: "Open Quiz scores for funder reports" })
        .getAttribute("href"),
    ).toBe("/product-hub/ideas/i-1");
    expect(
      within(ideas)
        .getAllByTestId("idea-state-chip")
        .map(c => c.textContent),
    ).toEqual(["In interview", "Not started", "Closed"]);
    expect(api.listCalls.at(-1)).toBeNull();

    const filter = within(ideas).getByRole("group", { name: "Show ideas by state" });
    fireEvent.click(within(filter).getByRole("button", { name: "Not started" }));
    expect(api.listCalls.at(-1)).toBe("not_started");
    expect(within(ideas).getByText("Second")).toBeTruthy();
    expect(within(ideas).queryByText("Old declined work")).toBeNull();
    expect(within(ideas).getByText(/Not started ideas ask nothing/)).toBeTruthy();
    expect(
      within(filter).getByRole("button", { name: "Not started" }).getAttribute("aria-pressed"),
    ).toBe("true");

    fireEvent.click(within(filter).getByRole("button", { name: "Opportunity" }));
    expect(within(ideas).getByText("No ideas have become Opportunities yet.")).toBeTruthy();
  });

  it("says when a list couldn't load", () => {
    api.listFailed.current = true;
    renderHome();
    expect(
      within(screen.getByTestId("my-ideas")).getByText("Couldn't load this list."),
    ).toBeTruthy();
  });

  it("shows 'n of m locked' in place of the status once an idea's pieces are set up (chunk 05)", () => {
    api.ideas = [
      idea({ id: "i-1", title: "With pieces", state: "in_interview" }),
      idea({ id: "i-2", title: "Without pieces" }),
    ];
    api.summaries = [{ ideaId: "i-1", locked: 1, needed: 3, pinned: 5 }];
    renderHome();
    const list = screen.getByTestId("my-ideas");
    expect(within(list).getByTestId("idea-pieces-chip").textContent).toBe("1 of 3 locked");
    expect(within(list).getAllByTestId("idea-pieces-chip")).toHaveLength(1);
    expect(within(list).getByTestId("idea-state-chip").textContent).toBe("Not started");
  });
});
