import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

import { hubRolesFixture, decisionRulesFixture } from "./fixture";

const api = vi.hoisted(() => ({ save: vi.fn(), load: vi.fn(), refetch: vi.fn() }));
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
  useUpdateHubGeneralMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubRolesQuery: () => ({ data: hubRolesFixture() }),
}));

const { DecisionRules } = await import("../settings/DecisionRules");

const manual = () => within(screen.getByTestId("hub-decision-manual"));
const notes = () => within(screen.getByTestId("hub-decision-notes"));
const changes = () => within(screen.getByTestId("hub-decision-changes"));
// Text fields change with a value; a design-system select is opened and its option clicked by name.
const pick = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const choose = (el: HTMLElement, option: string) => pickOption(el, option);

beforeEach(() => {
  vi.clearAllMocks();
  api.save.mockReturnValue({ unwrap: () => Promise.resolve({ version: 4, created: true }) });
});

describe("Settings › How things get decided (12-23)", () => {
  it("opens on what is saved, with nothing to save", () => {
    render(<DecisionRules homeReportsBugs={false} readOnly={false} />);
    expect(manual().getByText("3 of 3 checks required")).toBeInTheDocument();
    expect(notes().getByText("1 of 1 checks required")).toBeInTheDocument();
    expect(screen.queryByTestId("hub-decision-changes")).toBeNull();
  });

  it("says what a save would change, then sends the whole page as one version", async () => {
    render(<DecisionRules homeReportsBugs={false} readOnly={false} />);
    await choose(manual().getByLabelText("Needed: Has a user story"), "Optional");
    await choose(manual().getByLabelText("Who answers: Says what changes"), "Ask the person");
    pick(notes().getByLabelText("Sources that must agree"), "4");
    expect(
      changes().getByText("Manual opportunities: 3 required checks now, 2 after"),
    ).toBeInTheDocument();
    expect(changes().getByText("Says what changes: the person is now asked")).toBeInTheDocument();
    expect(changes().getByText("Sources that must agree: 2 now, 4 after")).toBeInTheDocument();
    fireEvent.click(changes().getByRole("button", { name: "Save everything as version 4" }));
    await waitFor(() =>
      expect(screen.getByTestId("hub-decision-notice")).toHaveTextContent(
        "Saved as version 4. Ideas already being interviewed keep theirs.",
      ),
    );
    const sent = api.save.mock.calls[0][0];
    expect(sent.baseVersion).toBe(3);
    expect(sent.manual.map((x: { who: string; required: boolean }) => [x.who, x.required])).toEqual(
      [
        ["person", true],
        ["person", true],
        ["agent", false],
      ],
    );
    expect(sent.limits.evidenceMinSignals).toBe(4);
    expect(sent.manual[0]).not.toHaveProperty("id");
  });

  it("won't save a list with nothing required, or more people's notes than sources", () => {
    render(<DecisionRules homeReportsBugs={false} readOnly={false} />);
    fireEvent.click(manual().getByRole("button", { name: "Make all optional" }));
    const save = () => changes().getByRole("button", { name: /Save everything/ });
    expect(changes().getByText(/Manual opportunities has no required check/)).toBeInTheDocument();
    expect(save()).toBeDisabled();
    fireEvent.click(changes().getByRole("button", { name: "Discard changes" }));
    pick(notes().getByLabelText("Of those, notes by people"), "3");
    expect(changes().getByText(/Notes by people can't be more/)).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("warns, without stopping the save, when the person is asked nothing", async () => {
    render(<DecisionRules homeReportsBugs={false} readOnly={false} />);
    await choose(manual().getByLabelText("Who answers: Clear why"), "Agent works it out");
    expect(changes().getByText(/The person is asked nothing/)).toBeInTheDocument();
    expect(changes().getByRole("button", { name: /Save everything/ })).toBeEnabled();
  });

  it("adds a check for the agent, optional until someone says otherwise", async () => {
    render(<DecisionRules homeReportsBugs={false} readOnly={false} />);
    fireEvent.click(manual().getByRole("button", { name: "Add a check" }));
    const panel = within(screen.getByRole("dialog"));
    expect(panel.getByRole("button", { name: "Done" })).toBeDisabled();
    pick(panel.getByLabelText("Check"), "Names a budget");
    pick(panel.getByLabelText("What must be true, in plain words"), "It says what it may cost.");
    fireEvent.click(panel.getByRole("button", { name: "Done" }));
    expect(manual().getByLabelText("Who answers: Names a budget")).toHaveTextContent(
      "Agent works it out",
    );
    expect(manual().getByLabelText("Needed: Names a budget")).toHaveTextContent("Optional");
    expect(changes().getByText("Manual opportunities, added: Names a budget")).toBeInTheDocument();
  });

  it("copies the manual checks to the notes, and removes one", () => {
    render(<DecisionRules homeReportsBugs={false} readOnly={false} />);
    fireEvent.click(notes().getByRole("button", { name: "Copy the manual checks" }));
    expect(notes().getByText("3 of 3 checks required")).toBeInTheDocument();
    fireEvent.click(notes().getByRole("button", { name: "Has a user story" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove this check" }));
    expect(notes().getByText("2 of 2 checks required")).toBeInTheDocument();
    expect(manual().getByText("3 of 3 checks required")).toBeInTheDocument();
  });

  it("restoring fills the page with that version and saves nothing by itself", async () => {
    api.load.mockResolvedValue({
      data: { ...decisionRulesFixture, version: 1, manual: [decisionRulesFixture.manual[0]] },
    });
    render(<DecisionRules homeReportsBugs={false} readOnly={false} />);
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(screen.getByText("What the Hub used before this page")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect(await manual().findByText("1 of 1 checks required")).toBeInTheDocument();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("offers the newer version when someone saved meanwhile", async () => {
    api.save.mockReturnValue({ unwrap: () => Promise.reject({ status: 409, data: {} }) });
    render(<DecisionRules homeReportsBugs={false} readOnly={false} />);
    await choose(manual().getByLabelText("Needed: Has a user story"), "Optional");
    fireEvent.click(changes().getByRole("button", { name: /Save everything/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Load the latest" }));
    expect(api.refetch).toHaveBeenCalled();
  });
});

describe("Definitions (12-23)", () => {
  const box = () => within(screen.getByTestId("hub-decision-definitions"));
  const open = (readOnly = false) =>
    render(<DecisionRules homeReportsBugs={false} readOnly={readOnly} />);

  it("shows the five words first, and saves a reworded one with the page", async () => {
    open();
    expect(
      box()
        .getAllByRole("rowheader")
        .map(x => x.textContent),
    ).toEqual(["Note", "Theme", "Idea", "Opportunity", "Bug"]);
    fireEvent.click(box().getByRole("button", { name: "Bug" }));
    const panel = within(screen.getByRole("dialog"));
    pick(panel.getByLabelText("What it is"), "It stopped working.");
    fireEvent.click(panel.getByRole("button", { name: "Done" }));
    pick(box().getByLabelText("What makes an opportunity good"), "It matters.\n\nWe saw it.\n");
    expect(changes().getByText("Definitions, reworded: Bug")).toBeInTheDocument();
    expect(changes().getByText("Definitions: what makes an opportunity good")).toBeInTheDocument();
    fireEvent.click(changes().getByRole("button", { name: /Save everything/ }));
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    const { definitions } = api.save.mock.calls[0][0];
    expect(definitions.words.bug).toEqual({ is: "It stopped working.", isNot: "Could be better." });
    expect(definitions.good).toEqual(["It matters.", "We saw it."]);
  });

  it("starts with no examples; one needs its reason", async () => {
    open();
    expect(box().getByText(/No examples yet/)).toBeInTheDocument();
    fireEvent.click(box().getByRole("button", { name: "Add an example" }));
    const panel = within(screen.getByRole("dialog"));
    pick(panel.getByLabelText("The opportunity, as it was written"), "Add a dashboard.");
    await choose(panel.getByLabelText("Is it a good one?"), "Not good");
    expect(panel.getByRole("button", { name: "Done" })).toBeDisabled();
    pick(panel.getByLabelText("Why"), "It is a solution.");
    fireEvent.click(panel.getByRole("button", { name: "Done" }));
    expect(box().getByText("Not good")).toBeInTheDocument();
    expect(changes().getByText("Definitions, examples: 0 now, 1 after")).toBeInTheDocument();
  });

  it("won't save without a point, or without both sizes", () => {
    open();
    pick(box().getByLabelText("What makes an opportunity good"), " \n");
    pick(box().getByLabelText("Too big when"), "");
    expect(changes().getByText(/Say at least one thing/)).toBeInTheDocument();
    expect(changes().getByText(/too big and when it is too small/)).toBeInTheDocument();
    expect(changes().getByRole("button", { name: /Save everything/ })).toBeDisabled();
  });

  it("restoring a version from before definitions keeps the ones on the page", async () => {
    api.load.mockResolvedValue({
      data: { ...decisionRulesFixture, version: 1, definitions: null, notes: [] },
    });
    open();
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() =>
      expect(screen.getByTestId("hub-decision-notice")).toHaveTextContent(
        /from before definitions/,
      ),
    );
    expect(box().getByText("Something noticed.")).toBeInTheDocument();
  });

  it("is read only for everyone else", () => {
    open(true);
    expect(box().queryByRole("button", { name: "Add an example" })).toBeNull();
    expect(box().getByLabelText("Too big when")).toBeDisabled();
    fireEvent.click(box().getByRole("button", { name: "Opportunity" }));
    expect(screen.getByLabelText("What it is")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });
});
