import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { decisionRulesFixture } from "./fixture";

const api = vi.hoisted(() => ({ save: vi.fn(), load: vi.fn(), refetch: vi.fn() }));
vi.mock("@api/productHubDecisionRules", () => ({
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
}));

const { DecisionRules } = await import("../settings/DecisionRules");

const manual = () => within(screen.getByTestId("hub-decision-manual"));
const notes = () => within(screen.getByTestId("hub-decision-notes"));
const changes = () => within(screen.getByTestId("hub-decision-changes"));
const pick = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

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
    pick(manual().getByLabelText("Needed: Has a user story"), "optional");
    pick(manual().getByLabelText("Who answers: Says what changes"), "person");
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

  it("warns, without stopping the save, when the person is asked nothing", () => {
    render(<DecisionRules homeReportsBugs={false} readOnly={false} />);
    pick(manual().getByLabelText("Who answers: Clear why"), "agent");
    expect(changes().getByText(/The person is asked nothing/)).toBeInTheDocument();
    expect(changes().getByRole("button", { name: /Save everything/ })).toBeEnabled();
  });

  it("adds a check for the agent, optional until someone says otherwise", () => {
    render(<DecisionRules homeReportsBugs={false} readOnly={false} />);
    fireEvent.click(manual().getByRole("button", { name: "Add a check" }));
    const panel = within(screen.getByRole("dialog"));
    expect(panel.getByRole("button", { name: "Done" })).toBeDisabled();
    pick(panel.getByLabelText("Check"), "Names a budget");
    pick(panel.getByLabelText("What must be true, in plain words"), "It says what it may cost.");
    fireEvent.click(panel.getByRole("button", { name: "Done" }));
    expect(manual().getByLabelText("Who answers: Names a budget")).toHaveValue("agent");
    expect(manual().getByLabelText("Needed: Names a budget")).toHaveValue("optional");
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
    pick(manual().getByLabelText("Needed: Has a user story"), "optional");
    fireEvent.click(changes().getByRole("button", { name: /Save everything/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Load the latest" }));
    expect(api.refetch).toHaveBeenCalled();
  });
});
