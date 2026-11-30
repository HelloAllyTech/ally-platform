import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HomeSavesContext } from "../../../pages/AssistantHome/useHomeField";
import { apiMock, book, rejects } from "./apiMock";
import { BOT, chunk } from "./fixtures";

vi.mock("@api", async () => (await import("./apiMock")).apiMock());

const { ChunkRow } = await import("../ChunkRow");
const { PhoneContext } = await import("../hooks");

const saves = { changed: vi.fn(), status: vi.fn() };
const renderRow = (props: Partial<React.ComponentProps<typeof ChunkRow>> = {}) =>
  render(
    <HomeSavesContext.Provider value={saves}>
      <ul>
        <ChunkRow botId={BOT} chunk={chunk()} canEdit {...props} />
      </ul>
    </HomeSavesContext.Provider>,
  );

beforeEach(() => {
  book.reset();
  saves.changed.mockReset();
});

describe("ChunkRow", () => {
  it("shows the words, and says in words when a passage was typed by hand or edited", () => {
    renderRow({ chunk: chunk({ origin: "author", text: "We close on Sundays." }) });
    expect(screen.getByText("We close on Sundays.")).toBeInTheDocument();
    expect(screen.getByTestId("chunk-badge-byHand")).toHaveTextContent("Typed by hand");
  });

  it("shows 'Waiting for credits' on a hand edit that is saved but not prepared, and says what the assistant uses meanwhile", () => {
    renderRow({ chunk: chunk({ origin: "edited", indexing: "waiting" }) });
    expect(screen.getByTestId("chunk-badge-waitingForCredits")).toHaveTextContent(
      "Waiting for credits",
    );
    expect(screen.getByRole("status")).toHaveTextContent(/keeps using the old wording/i);
  });

  it("has no Edit or Delete for someone who may not change it (a viewer, a shared chapter)", () => {
    renderRow({ canEdit: false });
    expect(screen.queryByRole("button", { name: /edit/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /delete/i })).toBeNull();
  });

  it("saves an edit, and the home's toast offers Undo that restores the old words", async () => {
    book.answers.edit = { chunk: chunk({ id: "ck-2", text: "Shifts are three hours." }) };
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /^edit passage/i }));
    const box = screen.getByLabelText("Passage text");
    fireEvent.change(box, { target: { value: "Shifts are three hours." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(book.calls[0]).toEqual({
        name: "edit",
        arg: { id: BOT, chunkId: "ck-1", text: "Shifts are three hours." },
      }),
    );
    await waitFor(() => expect(saves.changed).toHaveBeenCalledTimes(1));
    expect(saves.changed.mock.calls[0][1]).toBe("Passage edited");
    // Undo is another edit, of the new passage, back to the words from before.
    saves.changed.mock.calls[0][0]();
    expect(book.calls[1]).toEqual({
      name: "edit",
      arg: { id: BOT, chunkId: "ck-2", text: "Shifts are four hours long." },
    });
  });

  it("will not save empty text or text over 4,000 characters", () => {
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /^edit passage/i }));
    const box = screen.getByLabelText("Passage text");
    fireEvent.change(box, { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(box, { target: { value: "x".repeat(4001) } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByText(/up to 4,000 characters/i)).toBeInTheDocument();
  });

  it("Escape closes the editor without saving", () => {
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /^edit passage/i }));
    fireEvent.keyDown(screen.getByLabelText("Passage text"), { key: "Escape" });
    expect(screen.queryByLabelText("Passage text")).toBeNull();
    expect(book.calls).toHaveLength(0);
  });

  it("shows both texts when a teammate saved first, and 'Keep mine' saves on top of theirs", async () => {
    const conflict = {
      errorCode: "chunk_edit_conflict",
      message: "Someone else…",
      yours: "My words",
      theirs: { chunkId: "ck-9", text: "Their words", editedBy: 2, at: "2026-11-29T10:00:00Z" },
    };
    book.answers.edit = rejects({ status: 409, data: conflict });
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /^edit passage/i }));
    fireEvent.change(screen.getByLabelText("Passage text"), { target: { value: "My words" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const view = await screen.findByTestId("chunk-conflict");
    expect(within(view).getByText("My words")).toBeInTheDocument();
    expect(within(view).getByText("Their words")).toBeInTheDocument();
    expect(view).toHaveTextContent("Someone else changed this passage while you were editing.");

    book.answers.edit = { chunk: chunk({ id: "ck-10", text: "My words" }) };
    fireEvent.click(within(view).getByRole("button", { name: "Keep mine" }));
    await waitFor(() =>
      expect(book.calls[1]).toEqual({
        name: "edit",
        arg: { id: BOT, chunkId: "ck-9", text: "My words" },
      }),
    );
  });

  it("'Use theirs' closes the editor and reloads the chapter without saving", async () => {
    const onReload = vi.fn();
    book.answers.edit = rejects({
      status: 409,
      data: {
        errorCode: "chunk_edit_conflict",
        message: "x",
        yours: "Mine",
        theirs: { chunkId: "ck-9", text: "Theirs", editedBy: null, at: "2026-11-29T10:00:00Z" },
      },
    });
    renderRow({ onReload });
    fireEvent.click(screen.getByRole("button", { name: /^edit passage/i }));
    fireEvent.change(screen.getByLabelText("Passage text"), { target: { value: "Mine" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use theirs" }));
    expect(onReload).toHaveBeenCalled();
    expect(screen.queryByTestId("chunk-conflict")).toBeNull();
    expect(book.calls).toHaveLength(1);
  });

  it("reads both texts from ally-be's real 409 body, where they sit under details", async () => {
    book.answers.edit = rejects({
      status: 409,
      data: {
        statusCode: 409,
        errorCode: "chunk_edit_conflict",
        message: "Someone else changed this passage while you were editing.",
        details: {
          yours: "Mine",
          theirs: { chunkId: "ck-9", text: "Theirs", editedBy: 2, at: "2026-11-29T05:08:35Z" },
        },
      },
    });
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /^edit passage/i }));
    fireEvent.change(screen.getByLabelText("Passage text"), { target: { value: "Mine" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const view = await screen.findByTestId("chunk-conflict");
    expect(view).toHaveTextContent("Theirs");
    expect(view).toHaveTextContent("Mine");
    expect(within(view).getByRole("button", { name: "Keep mine" })).toBeInTheDocument();
  });

  it("only offers a way out when the other version is gone", async () => {
    book.answers.edit = rejects({
      status: 409,
      data: { errorCode: "chunk_edit_conflict", message: "x", yours: "Mine", theirs: null },
    });
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /^edit passage/i }));
    fireEvent.change(screen.getByLabelText("Passage text"), { target: { value: "Mine" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const view = await screen.findByTestId("chunk-conflict");
    expect(within(view).queryByRole("button", { name: "Keep mine" })).toBeNull();
    expect(within(view).getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("keeps the text and says so when a save fails for another reason", async () => {
    book.answers.edit = rejects({ status: 500, data: {} });
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /^edit passage/i }));
    fireEvent.change(screen.getByLabelText("Passage text"), { target: { value: "Changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Your text is still here/);
    expect(screen.getByLabelText("Passage text")).toHaveValue("Changed");
  });

  it("asks before deleting, then deletes and offers Undo that adds the words back in the same chapter", async () => {
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /^delete passage/i }));
    expect(screen.getByText(/stops using it at once/i)).toBeInTheDocument();
    expect(book.calls).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Delete passage" }));
    await waitFor(() =>
      expect(book.calls[0]).toEqual({ name: "delete", arg: { id: BOT, chunkId: "ck-1" } }),
    );
    await waitFor(() => expect(saves.changed).toHaveBeenCalled());
    expect(saves.changed.mock.calls[0][1]).toBe("Passage deleted");
    saves.changed.mock.calls[0][0]();
    expect(book.calls[1]).toEqual({
      name: "add",
      arg: { id: BOT, text: "Shifts are four hours long.", chapterId: "ch-1" },
    });
  });

  it("'Keep it' cancels a delete", () => {
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /^delete passage/i }));
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(book.calls).toHaveLength(0);
    expect(screen.queryByText(/stops using it at once/i)).toBeNull();
  });

  it("offers 'Doesn't belong here' only where the copilot is wired in", () => {
    const onAskCopilot = vi.fn();
    const { unmount } = renderRow();
    expect(screen.queryByRole("button", { name: /doesn.t belong here/i })).toBeNull();
    unmount();
    renderRow({ onAskCopilot });
    fireEvent.click(screen.getByRole("button", { name: /doesn.t belong here/i }));
    expect(onAskCopilot).toHaveBeenCalledWith(expect.objectContaining({ id: "ck-1" }), "misplaced");
  });

  it("on a phone says 'Ask the copilot to fix this' instead", () => {
    render(
      <PhoneContext.Provider value>
        <ul>
          <ChunkRow botId={BOT} chunk={chunk()} canEdit={false} onAskCopilot={vi.fn()} />
        </ul>
      </PhoneContext.Provider>,
    );
    expect(
      screen.getByRole("button", { name: /ask the copilot to fix this/i }),
    ).toBeInTheDocument();
  });

  it("selects for a bulk delete with a box named by the passage", () => {
    const onToggle = vi.fn();
    renderRow({ selection: { selected: false, onToggle } });
    fireEvent.click(
      screen.getByRole("checkbox", { name: /select this passage: shifts are four hours/i }),
    );
    expect(onToggle).toHaveBeenCalled();
  });
});
