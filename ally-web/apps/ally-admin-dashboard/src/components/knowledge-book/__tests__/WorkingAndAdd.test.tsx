import React from "react";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiMock, book } from "./apiMock";
import { BOT, source } from "./fixtures";

vi.mock("@api", async () => (await import("./apiMock")).apiMock());
vi.mock("axios", () => ({ default: { put: vi.fn(() => Promise.resolve({})) } }));

const { WorkingIndicator } = await import("../WorkingIndicator");
const { AddSource } = await import("../AddSource");

const reading = (over = {}) =>
  source({ id: "r", title: "Handbook", status: "chunking", step: "chaptering", ...over });

describe("WorkingIndicator", () => {
  it("is a polite live region even when nothing is happening, so the first step is announced", () => {
    render(<WorkingIndicator sources={[source()]} />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByTestId("working")).toBeNull();
  });

  it("names the step, and how many more are being read", () => {
    render(<WorkingIndicator sources={[reading(), reading({ id: "r2", title: "Site" })]} />);
    expect(screen.getByTestId("working")).toHaveTextContent(
      "Working: Organising into chapters (+1)",
    );
  });

  it("says Ready once when a source that was being read finishes, and can be dismissed", () => {
    const { rerender } = render(<WorkingIndicator sources={[reading()]} />);
    expect(screen.queryByTestId("ready-notice")).toBeNull();
    rerender(<WorkingIndicator sources={[source({ id: "r", title: "Handbook" })]} />);
    const notice = screen.getByTestId("ready-notice");
    expect(notice).toHaveTextContent("Handbook is ready. Your good bot can use it now.");
    // A poll that changes nothing does not announce it again.
    rerender(<WorkingIndicator sources={[source({ id: "r", title: "Handbook" })]} />);
    expect(screen.getAllByTestId("ready-notice")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("ready-notice")).toBeNull();
  });

  it("says Ready for a read that started and finished between two looks (P8)", () => {
    const done = (at: string) =>
      source({ id: "q", title: "Price list", lastSyncedAt: at, sourceType: "paste" });
    // Before the first read the header passes no sources: that is not a baseline.
    const { rerender } = render(<WorkingIndicator sources={[]} />);
    rerender(<WorkingIndicator sources={[done("2026-11-29T10:00:00Z")]} />);
    // The first look announces nothing: it is how things already were.
    expect(screen.queryByTestId("ready-notice")).toBeNull();
    rerender(<WorkingIndicator sources={[done("2026-11-29T10:05:00Z")]} />);
    expect(screen.getByTestId("ready-notice")).toHaveTextContent("Price list is ready.");
    // A source added and finished between looks counts too; typed-by-hand passages never do.
    rerender(
      <WorkingIndicator
        sources={[
          done("2026-11-29T10:05:00Z"),
          source({ id: "n", title: "New page", lastSyncedAt: "2026-11-29T10:06:00Z" }),
          source({ id: "m", title: "Typed by hand", sourceType: "manual", lastSyncedAt: "x" }),
        ]}
      />,
    );
    expect(screen.getAllByTestId("ready-notice").map(n => n.textContent)).toEqual([
      expect.stringContaining("Price list"),
      expect.stringContaining("New page"),
    ]);
  });

  it("does not say Ready for a source that stopped because it failed", () => {
    const { rerender } = render(<WorkingIndicator sources={[reading()]} />);
    rerender(
      <WorkingIndicator sources={[source({ id: "r", status: "failed", step: "failed" })]} />,
    );
    expect(screen.queryByTestId("ready-notice")).toBeNull();
  });
});

describe("AddSource", () => {
  beforeEach(() => book.reset());
  const renderAdd = () => {
    const onDone = vi.fn();
    render(<AddSource botId={BOT} onDone={onDone} onCancel={vi.fn()} />);
    return onDone;
  };

  it("adds pasted text as a private paste document", async () => {
    const onDone = renderAdd();
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Opening hours" } });
    fireEvent.change(screen.getByLabelText("Text to add"), {
      target: { value: "We open at nine." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(book.calls[0]).toEqual({
      name: "createDocument",
      arg: { id: BOT, title: "Opening hours", sourceType: "paste", text: "We open at nine." },
    });
  });

  it("adds a website by its address, and refuses something that is not one", async () => {
    const onDone = renderAdd();
    fireEvent.click(screen.getByRole("radio", { name: "Website" }));
    fireEvent.change(screen.getByLabelText("Website address"), {
      target: { value: "yourcharity" },
    });
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Website address"), {
      target: { value: "https://www.yourcharity.org/help/" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(book.calls[0].arg).toEqual({
      id: BOT,
      title: "yourcharity.org/help",
      sourceType: "url",
      sourceUrl: "https://www.yourcharity.org/help/",
    });
  });

  it("uploads a file through a presigned address, then adds it", async () => {
    book.answers.uploadUrl = { presignedUrl: "https://s3.test/put", fileUrl: "https://s3.test/f" };
    const onDone = renderAdd();
    fireEvent.click(screen.getByRole("radio", { name: "File" }));
    const file = new File(["%PDF"], "guide.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByTestId("add-source-file"), { target: { files: [file] } });
    expect(screen.getByRole("status")).toHaveTextContent("guide.pdf");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(book.calls.map(c => c.name)).toEqual(["uploadUrl", "createDocument"]);
    expect(book.calls[1].arg).toMatchObject({
      sourceType: "pdf",
      title: "guide",
      fileName: "guide.pdf",
    });
  });

  it("refuses a file that cannot be read, in words", () => {
    renderAdd();
    fireEvent.click(screen.getByRole("radio", { name: "File" }));
    const file = new File(["x"], "photo.png", { type: "image/png" });
    fireEvent.change(screen.getByTestId("add-source-file"), { target: { files: [file] } });
    expect(screen.getByRole("alert")).toHaveTextContent(/PDF, Word or EPUB/);
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });

  it("keeps what was typed and says so when adding fails", async () => {
    book.answers.createDocument = { __reject: true, error: { status: 500, data: {} } };
    const onDone = renderAdd();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "T" } });
    fireEvent.change(screen.getByLabelText("Text to add"), { target: { value: "Body" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn.t add that/i);
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Text to add")).toHaveValue("Body");
  });
});
