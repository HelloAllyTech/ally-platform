import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TellMeSomethingElse } from "../parts/TellMeSomethingElse";

describe("TellMeSomethingElse", () => {
  it("opens 'Tell me something else', sends, and closes with Esc", () => {
    const onSend = vi.fn();
    render(
      <TellMeSomethingElse
        labels={{
          collapsed: "Tell me something else",
          placeholder: "Correct something",
          send: "Send",
          stop: "Stop",
        }}
        busy={false}
        onSend={onSend}
        onStop={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("Tell me something else"));
    const input = screen.getByPlaceholderText("Correct something");
    fireEvent.change(input, { target: { value: "We close at 6 on Fridays" } });
    fireEvent.submit(input.closest("form")!);
    expect(onSend).toHaveBeenCalledWith("We close at 6 on Fridays");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByPlaceholderText("Correct something")).toBeNull();
  });
});
