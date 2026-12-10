import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ChatComposer, type ChatComposerAttach } from "../ChatComposer";

const attach = (over: Partial<ChatComposerAttach> = {}): ChatComposerAttach => ({
  linkIn: draft =>
    draft.includes("https://example.org") ? { url: "https://example.org", label: "Add it" } : null,
  onLink: vi.fn(),
  onFile: vi.fn(),
  accept: ".pdf",
  strings: { file: "Add a document", fileHelp: "help", adding: "Adding…", drop: "Drop it" },
  ...over,
});

describe("ChatComposer with links and documents", () => {
  it("offers to add a link in the draft, and takes it out of the draft", () => {
    const a = attach();
    render(<ChatComposer onSend={vi.fn()} onStop={vi.fn()} isStreaming={false} attach={a} />);
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "read https://example.org" } });
    fireEvent.click(screen.getByRole("button", { name: "Add it" }));
    expect(a.onLink).toHaveBeenCalledWith("https://example.org");
    expect(box).toHaveValue("read");
  });

  it("adds a chosen document", () => {
    const a = attach();
    render(<ChatComposer onSend={vi.fn()} onStop={vi.fn()} isStreaming={false} attach={a} />);
    const file = new File(["x"], "guide.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("Add a document", { selector: "input" }), {
      target: { files: [file] },
    });
    expect(a.onFile).toHaveBeenCalledWith(file);
  });

  it("adds a dropped document", () => {
    const a = attach();
    render(<ChatComposer onSend={vi.fn()} onStop={vi.fn()} isStreaming={false} attach={a} />);
    const file = new File(["x"], "guide.pdf", { type: "application/pdf" });
    fireEvent.drop(screen.getByTestId("composer-attach"), {
      dataTransfer: { files: [file], types: ["Files"] },
    });
    expect(a.onFile).toHaveBeenCalledWith(file);
  });

  it("draws the plain composer without attach", () => {
    render(<ChatComposer onSend={vi.fn()} onStop={vi.fn()} isStreaming={false} />);
    expect(screen.queryByTestId("composer-attach")).toBeNull();
  });
});
