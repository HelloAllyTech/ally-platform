import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pickOption } from "@src/test-utils/dsPick";

import { generatorApi } from "./generatorMock";
import { ownerApi } from "./ownerDecisionsMock";
import { onePageFixture, prdFixture } from "./shelfFixture";
import { refused, shelfApi } from "./shelfMock";

vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("@api/productHubShelf", async () => (await import("./shelfMock")).module());
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../useHubSignedIn", () => ({ useHubSignedIn: () => ({ userId: 1 }) }));
vi.mock("../needs-you/useAcceptPerson", () => ({
  useAcceptPerson: () => {
    const [person, setPerson] = React.useState("");
    return {
      people: [{ userId: 7, name: "Meera" }],
      person,
      setPerson,
      labelOf: (p: { name: string }) => p.name,
    };
  },
}));

const { GeneratedDraftPage } = await import("../needs-you/GeneratedDraftPage");

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;
const tree = () => (
  <MemoryRouter initialEntries={["/product-hub/needs-you/drafts/d1"]}>
    <Where />
    <Routes>
      <Route path="/product-hub/needs-you/drafts/:id" element={<GeneratedDraftPage />} />
      <Route path="*" element={null} />
    </Routes>
  </MemoryRouter>
);
const open = (over = {}) => {
  generatorApi.draft.current = prdFixture(over);
  return render(tree());
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const where = () => screen.getByTestId("where").textContent;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const pickBuilder = () =>
  pickOption(screen.getByRole("combobox", { name: "Who builds it?" }), "Meera");

beforeEach(() => {
  for (const f of [
    ownerApi.accept,
    ownerApi.reject,
    ownerApi.sendBack,
    shelfApi.edit,
    shelfApi.ask,
  ])
    f.mockReset();
  shelfApi.talkOptions.mockReset();
  shelfApi.talk.current = { talk: [] };
});

describe("the one-page PRD (12-29)", () => {
  it("reads in the order it is decided, with the rest closed", () => {
    open();
    const page = screen.getByTestId("hub-prd-page");
    const order = within(page)
      .getAllByRole("region")
      .map(x => x.getAttribute("data-testid"));
    expect(order).toEqual([
      "hub-prd-bet",
      "hub-prd-objection",
      "hub-prd-effort",
      "hub-prd-problem",
      "hub-prd-scope",
      "hub-prd-check",
      "hub-prd-requirements",
      "hub-prd-evidence",
      "hub-prd-guesses",
      "hub-prd-sources",
      "hub-prd-critic",
    ]);
    expect(page.textContent).toContain("should go from 40% to 60% by 31 Mar 2027");
    // Its proof: the words the bet rests on, then what is behind the problem.
    const proof = within(screen.getByTestId("hub-prd-problem")).getAllByTestId("hub-prd-source");
    expect(proof.map(x => x.textContent)).toEqual([
      expect.stringContaining("“I never know which bed is mine”"),
      expect.stringContaining("6 of 10 beds missed a day"),
    ]);
    expect(page.textContent).not.toContain("Every bed watered by nine.");
    fireEvent.click(within(screen.getByTestId("hub-prd-requirements")).getByRole("button"));
    expect(page.textContent).toContain("Every bed watered by nine.");
    fireEvent.click(within(screen.getByTestId("hub-prd-guesses")).getByRole("button"));
    expect(page.textContent).toContain("Weekend volunteers may differ.");
    expect(page.textContent).toContain("Do weekends count?");
    fireEvent.click(within(screen.getByTestId("hub-prd-critic")).getByRole("button"));
    expect(page.textContent).toContain("Yes, the gate is locked.");
  });

  it("puts the comment it came back with at the top", () => {
    open({ sentBackWith: "Make it smaller" });
    const box = screen.getByTestId("hub-prd-sent-back");
    expect(box.textContent).toContain("Make it smaller");
    expect(
      box.compareDocumentPosition(screen.getByTestId("hub-prd-bet")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows what the critic left open right after the objection, and nothing when it left none", () => {
    const page = onePageFixture();
    const withOpen = (items?: string[]) => ({
      onePage: { ...page, critic: { ...page.critic!, open: items } },
    });
    const { unmount } = open(withOpen(["Say who fills the list on weekends."]));
    const box = screen.getByTestId("hub-prd-open");
    expect(box.textContent).toContain("Say who fills the list on weekends.");
    expect(box.previousElementSibling).toBe(screen.getByTestId("hub-prd-objection"));
    expect(screen.getByTestId("hub-prd-critic").textContent).toContain("Passed, 1 still open");
    unmount();
    for (const none of [[], undefined]) {
      const view = open(withOpen(none));
      expect(screen.queryByTestId("hub-prd-open")).toBeNull();
      expect(screen.getByTestId("hub-prd-critic").textContent).not.toContain("still open");
      view.unmount();
    }
  });

  it("a PRD without the page keeps the one it had", () => {
    open({ onePage: null });
    expect(screen.queryByTestId("hub-prd-page")).toBeNull();
    expect(screen.getAllByTestId("hub-generated-section").length).toBeGreaterThan(0);
  });

  it("someone who can't decide reads all of it, the questions too, with no actions", () => {
    shelfApi.talk.current = {
      talk: [
        {
          id: "q1",
          userId: 2,
          userName: "Asha",
          kind: "question",
          body: "How many beds?",
          status: "done",
          reply: "Ten.",
          createdAt: "2027-01-06T06:00:00Z",
        },
      ],
    };
    open({ canDecide: false });
    expect(screen.getByText("Ten.")).toBeTruthy();
    expect(screen.queryByTestId("hub-prd-actions")).toBeNull();
    expect(screen.queryByLabelText("Ask about this PRD")).toBeNull();
  });

  it("has no actions once it is decided", () => {
    open({ waitingDecisionId: null, state: "accepted", code: "OPP-1" });
    expect(screen.queryByTestId("hub-prd-actions")).toBeNull();
    expect(screen.getByTestId("hub-generated-state").textContent).toBe("Approved");
  });
});

describe("deciding a PRD (12-29)", () => {
  it("approves the whole of it with a builder, and goes back to the shelf", async () => {
    ownerApi.accept.mockReturnValue({ code: "OPP-1" });
    open();
    press("Approve…");
    expect((button("Approve") as HTMLButtonElement).disabled).toBe(true);
    await pickBuilder();
    press("Approve");
    await waitFor(() => expect(where()).toBe("/product-hub/needs-you/prds"));
    expect(ownerApi.accept).toHaveBeenCalledWith({
      id: "dec1",
      assignee: "person",
      assigneeUserId: 7,
    });
  });

  it("approves only the ticked parts, and never none of them", async () => {
    ownerApi.accept.mockReturnValue({ code: "OPP-1" });
    open();
    press("Approve part…");
    await pickBuilder();
    fireEvent.click(screen.getByLabelText("Tick a bed"));
    press("Approve");
    await waitFor(() =>
      expect(ownerApi.accept).toHaveBeenCalledWith(expect.objectContaining({ keep: [0, 2] })),
    );
  });

  it("asks for at least one part", async () => {
    open();
    press("Approve part…");
    await pickBuilder();
    for (const x of ["See my beds", "Tick a bed", "Swap a bed"])
      fireEvent.click(screen.getByLabelText(x));
    expect((button("Approve") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Keep at least one part, or reject the PRD.")).toBeTruthy();
  });

  it("a refused approval says why and stays open", async () => {
    ownerApi.accept.mockReturnValue(refused("Pick someone else."));
    open();
    press("Approve…");
    await pickBuilder();
    press("Approve");
    expect(await screen.findByText("Pick someone else.")).toBeTruthy();
    expect(screen.getByTestId("hub-prd-approve")).toBeTruthy();
  });

  it("sends the version it was opened with, and says on the page when that is old", async () => {
    const message = "It changed since you opened it. Look again, then decide.";
    ownerApi.accept.mockReturnValue(refused(message, 409));
    const view = open({ version: "v1" });
    press("Approve part…");
    // Someone edits it behind the dialog: what was ticked was read in v1.
    generatorApi.draft.current = prdFixture({ version: "v2" });
    view.rerender(tree());
    await pickBuilder();
    press("Approve");
    expect((await screen.findByTestId("hub-prd-stale")).textContent).toBe(message);
    expect(ownerApi.accept.mock.calls[0][0]).toMatchObject({ version: "v1", keep: [0, 1, 2] });
    expect(screen.queryByTestId("hub-prd-approve")).toBeNull();
    press("Approve…");
    expect(screen.queryByTestId("hub-prd-stale")).toBeNull();
  });

  it("still says why when it turns out to be decided already", async () => {
    ownerApi.accept.mockReturnValue(refused("It is no longer waiting for you.", 409));
    const view = open({ version: "v1" });
    press("Approve…");
    await pickBuilder();
    press("Approve");
    await screen.findByTestId("hub-prd-stale");
    generatorApi.draft.current = prdFixture({ waitingDecisionId: null, state: "accepted" });
    view.rerender(tree());
    expect(screen.queryByTestId("hub-prd-actions")).toBeNull();
    expect(screen.getByText("It is no longer waiting for you.")).toBeTruthy();
  });

  it("sends it back with a comment", async () => {
    open();
    press("Send back…");
    type("What should change?", " a ");
    expect((button("Send back") as HTMLButtonElement).disabled).toBe(true);
    type("What should change?", " Make it smaller ");
    press("Send back");
    await waitFor(() => expect(where()).toBe("/product-hub/needs-you/prds"));
    expect(ownerApi.sendBack).toHaveBeenCalledWith({ id: "dec1", comment: "Make it smaller" });
  });

  it("rejects it with a reason", async () => {
    open();
    press("Reject…");
    const dialog = within(screen.getByTestId("hub-reject-dialog"));
    fireEvent.click(dialog.getAllByRole("radio")[0]);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Reject/ }));
    await waitFor(() => expect(ownerApi.reject).toHaveBeenCalled());
    expect(ownerApi.reject.mock.calls[0][0]).toMatchObject({ id: "dec1" });
  });
});

describe("editing a PRD (12-29)", () => {
  it("sends only what changed", async () => {
    shelfApi.edit.mockReturnValue({ changed: ["bet"] });
    open();
    press("Edit");
    expect(screen.queryByTestId("hub-prd-actions")).toBeNull();
    expect((button("Save changes") as HTMLButtonElement).disabled).toBe(true);
    type("“Beds watered on time” should get to", "55");
    type("What people would see", "One list\n\n A tick ");
    press("Save changes");
    await waitFor(() => expect(screen.queryByTestId("hub-prd-edit")).toBeNull());
    expect(shelfApi.edit).toHaveBeenCalledWith({
      id: "d1",
      edit: { bet: { to: 55 }, sees: ["One list", "A tick"] },
    });
  });

  it("says why it was refused and keeps the edits", async () => {
    shelfApi.edit.mockReturnValue(refused("The bet needs a date in the next year."));
    open();
    press("Edit");
    type("Title", "A shorter name");
    press("Save changes");
    expect(await screen.findByText("The bet needs a date in the next year.")).toBeTruthy();
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("A shorter name");
  });

  it("takes in someone else's change, keeps mine, and sends only mine", async () => {
    const message = "Someone else is changing it too. Look again, then save.";
    shelfApi.edit.mockReturnValue(refused(message, 409));
    const view = open();
    press("Edit");
    type("Title", "A shorter name");
    press("Save changes");
    expect(await screen.findByText(message)).toBeTruthy();
    const page = onePageFixture();
    generatorApi.draft.current = prdFixture({
      onePage: { ...page, objection: { ...page.objection, answer: "Their new answer" } },
    });
    view.rerender(tree());
    expect(screen.getByDisplayValue("Their new answer")).toBeTruthy();
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("A shorter name");
    press("Save changes");
    await waitFor(() => expect(shelfApi.edit).toHaveBeenCalledTimes(2));
    expect(shelfApi.edit.mock.calls[1][0]).toEqual({ id: "d1", edit: { title: "A shorter name" } });
    // Decided meanwhile: the form and what was typed stay.
    generatorApi.draft.current = prdFixture({ waitingDecisionId: null, state: "accepted" });
    view.rerender(tree());
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("A shorter name");
  });

  it("stops at what the page can hold, instead of losing it without a word", () => {
    open();
    press("Edit");
    type("What people would see", "1\n2\n3\n4\n5");
    expect(screen.getByText("Keep it to 4 lines.")).toBeTruthy();
    type("What people would see", "x".repeat(401));
    expect(screen.getByText("Keep each line under 400 characters.")).toBeTruthy();
    expect((button("Save changes") as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks how to get a first number when the metric has none", () => {
    const page = onePageFixture();
    open({
      onePage: {
        ...page,
        bet: { ...page.bet, from: null, to: null, collect: "Count from the log" },
      },
    });
    press("Edit");
    expect(screen.getByLabelText("How we'll get a first number")).toBeTruthy();
    expect(screen.queryByLabelText(/should get to/)).toBeNull();
  });
});

describe("asking about a PRD (12-29)", () => {
  it("says why a question can't be asked now, and keeps it", async () => {
    const message = "The last question is still being answered.";
    shelfApi.ask.mockReturnValue(refused(message, 409));
    open();
    type("Ask about this PRD", "Why now?");
    press("Ask");
    expect(await screen.findByText(message)).toBeTruthy();
    expect((screen.getByLabelText("Ask about this PRD") as HTMLTextAreaElement).value).toBe(
      "Why now?",
    );
  });

  it("jumps to the box from the actions, where a phone has it far below", () => {
    open();
    press("Ask a question");
    expect(document.activeElement).toBe(screen.getByLabelText("Ask about this PRD"));
  });

  const turn = (over: object) => ({
    id: "q1",
    userId: 1,
    userName: "Me",
    kind: "question",
    body: "How many beds?",
    status: "done",
    reply: null,
    createdAt: "2027-01-06T06:00:00Z",
    ...over,
  });

  it("asks what was typed, never a blank", async () => {
    open();
    type("Ask about this PRD", "   ");
    expect((button("Ask") as HTMLButtonElement).disabled).toBe(true);
    type("Ask about this PRD", " How many beds? ");
    press("Ask");
    await waitFor(() =>
      expect(shelfApi.ask).toHaveBeenCalledWith({ id: "d1", question: "How many beds?" }),
    );
    await waitFor(() =>
      expect((screen.getByLabelText("Ask about this PRD") as HTMLTextAreaElement).value).toBe(""),
    );
  });

  it("reads again only while an answer is being worked out", () => {
    const last = () => shelfApi.talkOptions.mock.calls.at(-1)?.[0].pollingInterval;
    const { unmount } = open();
    expect(last()).toBe(0);
    unmount();
    shelfApi.talk.current = { talk: [turn({ status: "working" })] };
    open();
    expect(last()).toBeGreaterThan(0);
    expect(screen.getByText("Working on the answer…")).toBeTruthy();
  });

  it("a failed answer says so and asks the same again", async () => {
    shelfApi.talk.current = { talk: [turn({ status: "failed" })] };
    open();
    expect(screen.getByText("The answer didn't come.")).toBeTruthy();
    press("Ask again");
    await waitFor(() =>
      expect(shelfApi.ask).toHaveBeenCalledWith({ id: "d1", question: "How many beds?" }),
    );
  });

  it("shows the changes made by hand in the same thread", () => {
    shelfApi.talk.current = {
      talk: [turn({ kind: "edit", userId: 2, userName: "Asha", body: "Changed the bet." })],
    };
    open();
    expect(screen.getByText("Changed the bet.")).toBeTruthy();
    expect(screen.getByText(/^Asha/)).toBeTruthy();
  });
});
