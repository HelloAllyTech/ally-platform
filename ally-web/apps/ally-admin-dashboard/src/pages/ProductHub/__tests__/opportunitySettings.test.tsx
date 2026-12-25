import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

import { decisionRulesFixture } from "./fixture";
import { bodyOf, draftOf, withRow } from "../settings/opportunity.rules";

const api = vi.hoisted(() => ({
  save: vi.fn(),
  load: vi.fn(),
  refetch: vi.fn(),
  phone: { current: false },
  edits: { current: [] as unknown[] },
}));
vi.mock("@api/productHubDecisionRules", async importOriginal => ({
  ...(await importOriginal<typeof import("@api/productHubDecisionRules")>()),
  useGetDecisionRulesQuery: () => ({
    data: decisionRulesFixture,
    isError: false,
    refetch: api.refetch,
  }),
  useGetDecisionRulesVersionsQuery: () => ({
    data: [
      { version: 3, isCurrent: true, savedAt: "2026-12-23", savedBy: { userId: 1, name: "Asha" } },
      { version: 1, isCurrent: false, savedAt: "2026-12-20", savedBy: null },
    ],
  }),
  useLazyGetDecisionRulesVersionQuery: () => [api.load, { isFetching: false }],
  useSaveDecisionRulesMutation: () => [api.save, { isLoading: false }],
}));
vi.mock("@api/productHub", async importOriginal => ({
  ...(await importOriginal<typeof import("@api/productHub")>()),
  useGetHubSettingsAuditQuery: () => ({ data: api.edits.current }),
  useGetHubPeopleOptionsQuery: () => ({ data: [{ userId: 7, name: "Ravi K" }] }),
}));
vi.mock("../usePhone", () => ({ usePhone: () => api.phone.current }));

const { OpportunitySettings } = await import("../settings/OpportunitySettings");

const open = (block?: "good" | "checks" | "questions") => {
  render(
    <MemoryRouter>
      <OpportunitySettings />
    </MemoryRouter>,
  );
  if (block)
    fireEvent.click(within(screen.getByTestId(`hub-block-${block}`)).getAllByRole("button")[0]);
};
const bar = () => within(screen.getByTestId("hub-settings-bar"));
const saveIt = () => bar().getByRole("button", { name: "Save" });
const tick = (list: string, check: string) =>
  screen.getByRole("checkbox", { name: `${list} opportunities: ${check}` });
const panel = () => within(screen.getByRole("dialog"));
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const sent = () => api.save.mock.calls[0][0];

beforeEach(() => {
  vi.clearAllMocks();
  api.phone.current = false;
  api.edits.current = [];
  api.save.mockReturnValue({ unwrap: () => Promise.resolve({ version: 4, created: true }) });
});

describe("Settings › Opportunities (12-25)", () => {
  it("opens closed, each block saying what it holds, with nothing to save", () => {
    open();
    expect(screen.getByText("2 points, 5 words defined, no examples yet")).toBeInTheDocument();
    expect(screen.getByText("3 for manual opportunities, 1 for agent ones")).toBeInTheDocument();
    expect(screen.getByText("Up to 5 for each opportunity")).toBeInTheDocument();
    expect(screen.queryByTestId("hub-check-row")).toBeNull();
    expect(screen.queryByTestId("hub-settings-bar")).toBeNull();
  });

  it("shows a check once, ticked for each kind of opportunity it applies to", () => {
    open("checks");
    expect(screen.getAllByTestId("hub-check-row")).toHaveLength(3);
    expect(tick("Agent", "Clear why")).toBeChecked();
    expect(tick("Agent", "Has a user story")).not.toBeChecked();
  });

  it("lists what a save would change, then sends the whole page", async () => {
    open("checks");
    fireEvent.click(tick("Agent", "Has a user story"));
    await pickOption(screen.getByLabelText("Needed: Says what changes"), "Optional");
    expect(bar().getByText("2 changes to save")).toBeInTheDocument();
    expect(bar().getByText("Says what changes: required now, optional after")).toBeInTheDocument();
    expect(
      bar().getByText(
        "Has a user story, applies to: manual opportunities now, manual and agent opportunities after",
      ),
    ).toBeInTheDocument();
    fireEvent.click(saveIt());
    expect(await screen.findByText(/^Saved\. Ideas already/)).toBeInTheDocument();
    expect(sent().baseVersion).toBe(3);
    expect(sent().manual.map((x: { who: string }) => x.who)).toEqual(["person", "agent", "agent"]);
    expect(sent().notes.map((x: { key: string }) => x.key)).toEqual(["clear_why", "story"]);
    expect(sent().manual[0]).not.toHaveProperty("id");
    expect(sent()).not.toHaveProperty("limits");
  });

  it("won't save a check that applies nowhere, or a list with nothing required", () => {
    open("checks");
    fireEvent.click(tick("Manual", "Has a user story"));
    expect(bar().getByText(/^Has a user story: tick manual or agent/)).toBeInTheDocument();
    expect(saveIt()).toBeDisabled();
    fireEvent.click(tick("Manual", "Has a user story"));
    expect(screen.queryByTestId("hub-settings-bar")).toBeNull();
    fireEvent.click(tick("Agent", "Clear why"));
    expect(
      bar().getByText("Agent opportunities need at least one required check."),
    ).toBeInTheDocument();
  });

  it("asks one role or person for one check, on both kinds of opportunity", async () => {
    open("checks");
    fireEvent.click(screen.getByRole("button", { name: "Edit Clear why" }));
    fireEvent.click(panel().getByRole("radio", { name: /Someone else/ }));
    expect(panel().getByRole("button", { name: "Done" })).toBeDisabled();
    fireEvent.focus(panel().getByLabelText("Role or person"));
    fireEvent.click(await panel().findByRole("button", { name: /Ravi K/ }));
    fireEvent.click(panel().getByRole("button", { name: "Done" }));
    expect(
      bar().getByText("Clear why, who answers: Idea owner now, Ravi K after"),
    ).toBeInTheDocument();
    fireEvent.click(saveIt());
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect(sent().manual[0]).toMatchObject({ askUserId: 7, askRoleId: null, who: "person" });
    expect(sent().notes[0]).toMatchObject({ askUserId: 7, askRoleId: null });
  });

  it("names who the agent asks when it can't work a check out", () => {
    open("checks");
    fireEvent.click(screen.getByRole("button", { name: "Edit Says what changes" }));
    expect(panel().getByText(/stays an open question in the PRD/)).toBeInTheDocument();
    fireEvent.click(panel().getByRole("checkbox", { name: "Agent opportunities" }));
    expect(
      panel().getByText(/asks whoever answers about the PRD: Product owner and Design\./),
    ).toBeInTheDocument();
    // An agent opportunity has no idea owner, so alone it doesn't offer one.
    fireEvent.click(panel().getByRole("checkbox", { name: "Manual opportunities" }));
    expect(panel().queryByRole("radio", { name: /idea's owner/ })).toBeNull();
  });

  it("warns, without stopping the save, when nobody is asked anything", async () => {
    open("checks");
    fireEvent.click(screen.getByRole("button", { name: "Edit Clear why" }));
    fireEvent.click(panel().getByRole("radio", { name: /The agent works it out/ }));
    fireEvent.click(panel().getByRole("button", { name: "Done" }));
    expect(bar().getByText(/nobody is asked anything/)).toBeInTheDocument();
    expect(saveIt()).toBeEnabled();
  });

  it("adds a check, and removes one", async () => {
    open("checks");
    fireEvent.click(screen.getByRole("button", { name: "Add a check" }));
    expect(panel().getByRole("button", { name: "Done" })).toBeDisabled();
    type(panel().getByLabelText("Check"), "Names a budget");
    type(panel().getByLabelText("What must be true"), "It says what it may cost.");
    fireEvent.click(panel().getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit Has a user story" }));
    fireEvent.click(panel().getByRole("button", { name: "Remove check" }));
    expect(bar().getByText("Added: Names a budget")).toBeInTheDocument();
    expect(bar().getByText("Removed: Has a user story")).toBeInTheDocument();
    fireEvent.click(saveIt());
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect(sent().notes.map((x: { label: string }) => x.label)).toEqual([
      "Clear why",
      "Names a budget",
    ]);
  });

  it("caps the questions, and stops a least over the most", async () => {
    open("questions");
    type(screen.getByLabelText("At least"), "6");
    expect(
      bar().getByText("Questions for each opportunity: the least can't be more than the most."),
    ).toBeInTheDocument();
    type(screen.getByLabelText("At least"), "0");
    type(screen.getByLabelText("At most"), "3");
    expect(
      bar().getByText("Questions for each opportunity, at most: 5 now, 3 after"),
    ).toBeInTheDocument();
    fireEvent.click(saveIt());
    await waitFor(() => expect(sent().questions).toEqual({ min: 0, max: 3 }));
  });

  it("on a phone a row says who answers and where it applies, and opens the check", () => {
    api.phone.current = true;
    open("checks");
    expect(screen.getByText("Idea owner · Manual and agent opportunities")).toBeInTheDocument();
    expect(screen.getAllByText("Agent · Manual opportunities")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /Has a user story/ }));
    expect(panel().getByLabelText("Check")).toHaveValue("Has a user story");
  });

  it("offers the newer version when someone saved meanwhile", async () => {
    api.save.mockReturnValue({ unwrap: () => Promise.reject({ status: 409, data: {} }) });
    open("checks");
    fireEvent.click(tick("Agent", "Has a user story"));
    fireEvent.click(saveIt());
    fireEvent.click(await screen.findByRole("button", { name: "Load the latest" }));
    expect(api.refetch).toHaveBeenCalled();
  });
});

describe("What a good one looks like", () => {
  it("rewords a point and a word, saved with the page", async () => {
    open("good");
    fireEvent.click(screen.getByRole("button", { name: "Edit Bug" }));
    type(panel().getByLabelText("What it is"), "It stopped working.");
    fireEvent.click(panel().getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit what makes a good opportunity" }));
    type(panel().getByLabelText("What makes an opportunity good"), "It matters.\n\nWe saw it.\n");
    fireEvent.click(panel().getByRole("button", { name: "Done" }));
    expect(bar().getByText("Reworded: what Bug means")).toBeInTheDocument();
    expect(bar().getByText("What makes an opportunity good")).toBeInTheDocument();
    fireEvent.click(saveIt());
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect(sent().definitions.words.bug.is).toBe("It stopped working.");
    expect(sent().definitions.good).toEqual(["It matters.", "We saw it."]);
  });

  it("needs a point and both sizes", () => {
    open("good");
    fireEvent.click(screen.getByRole("button", { name: "Edit what makes a good opportunity" }));
    type(panel().getByLabelText("Too big when"), "");
    expect(panel().getByRole("button", { name: "Done" })).toBeDisabled();
  });

  it("starts with no examples; one needs its reason", async () => {
    open("good");
    expect(screen.getByText(/^None yet\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add example" }));
    type(panel().getByLabelText("The opportunity, as it was written"), "Add a dashboard.");
    await pickOption(panel().getByLabelText("Is it a good one?"), "Not good");
    expect(panel().getByRole("button", { name: "Done" })).toBeDisabled();
    type(panel().getByLabelText("Why"), "It is a solution.");
    fireEvent.click(panel().getByRole("button", { name: "Done" }));
    expect(screen.getByText("Not good")).toBeInTheDocument();
    expect(bar().getByText("Examples: 0 now, 1 after")).toBeInTheDocument();
  });
});

describe("History", () => {
  it("restoring fills the page, keeps later definitions and saves nothing by itself", async () => {
    api.load.mockResolvedValue({
      data: {
        ...decisionRulesFixture,
        version: 1,
        manual: [decisionRulesFixture.manual[0]],
        definitions: null,
        questions: undefined,
      },
    });
    open();
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(screen.getByText("What the Hub used before this page")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect(
      await screen.findByText("1 for manual opportunities, 1 for agent ones"),
    ).toBeInTheDocument();
    expect(screen.getByText(/from before definitions/)).toBeInTheDocument();
    expect(screen.getByText("Up to 5 for each opportunity")).toBeInTheDocument();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("carries the questions' changes, which aren't part of a version", () => {
    api.edits.current = [
      {
        id: "e1",
        area: "general",
        action: "hub_agent",
        detail: { before: { questionsMax: 5 }, after: { questionsMax: 3 } },
        actor: { userId: 1, name: "Asha" },
        at: "2026-12-24",
      },
    ];
    open();
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(screen.getByText("Questions for each opportunity, at most: 5 to 3")).toBeInTheDocument();
  });
});

describe("two saved lists as one, and back", () => {
  const check = (key: string, over = {}) => ({
    key,
    label: key,
    check: "c",
    required: true,
    ...over,
  });

  it("changes nothing on a save with no edits, whatever the two lists hold", () => {
    const saved = {
      ...decisionRulesFixture,
      manual: [
        check("a", { who: "person" }),
        check("b", { who: "agent", askRoleId: "r1" }),
        check("c", { who: "agent", check: "worded for people" }),
      ],
      notes: [check("c"), check("b"), check("a", { askUserId: 7 })],
    } as typeof decisionRulesFixture;
    const body = bodyOf(draftOf(saved), saved);
    const keys = (list: { key?: string }[]) => list.map(x => x.key);
    expect(keys(body.manual)).toEqual(["a", "b", "c"]);
    expect(keys(body.notes)).toEqual(["c", "b", "a"]);
    expect(body.manual.map(x => x.check)).toEqual(["c", "c", "worded for people"]);
    expect(body.notes.map(x => x.askUserId)).toEqual([null, null, 7]);
  });

  it("ticking a check into a list that words it differently takes that one's place", () => {
    const { rows } = draftOf({
      ...decisionRulesFixture,
      manual: [check("a", { who: "person" }) as never],
      notes: [check("a", { check: "other words" })],
    });
    expect(rows).toHaveLength(2);
    expect(withRow(rows, { ...rows[0], agent: true })).toHaveLength(1);
  });
});
