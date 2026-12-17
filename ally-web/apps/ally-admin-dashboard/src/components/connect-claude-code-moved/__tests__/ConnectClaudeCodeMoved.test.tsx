import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { ConnectClaudeCodeMoved } from "../ConnectClaudeCodeMoved";

const renderAt = () =>
  render(
    <MemoryRouter initialEntries={["/context-library"]}>
      <Routes>
        <Route path="/context-library" element={<ConnectClaudeCodeMoved />} />
        <Route path="/connect-claude-code" element={<p>One key page</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("ConnectClaudeCodeMoved", () => {
  it("says where Connect Claude Code went, with a real link to it", () => {
    renderAt();
    expect(screen.getByTestId("connect-claude-code-moved")).toHaveTextContent(
      "Connect Claude Code is now in your profile menu: one key for every tool.",
    );
    expect(screen.getByRole("link", { name: "Connect Claude Code" })).toHaveAttribute(
      "href",
      "/connect-claude-code",
    );
  });

  it("opens the page in the app on a plain click", () => {
    renderAt();
    fireEvent.click(screen.getByRole("link", { name: "Connect Claude Code" }));
    expect(screen.getByText("One key page")).toBeInTheDocument();
  });

  it("leaves a modified click to the browser, so it can open a new tab", () => {
    renderAt();
    const link = screen.getByRole("link", { name: "Connect Claude Code" });
    // jsdom can't follow a link; stop the browser's own navigation once the component has passed.
    const stopBrowser = (event: Event) => event.preventDefault();
    document.addEventListener("click", stopBrowser);
    fireEvent.click(link, { metaKey: true });
    document.removeEventListener("click", stopBrowser);
    expect(screen.queryByText("One key page")).not.toBeInTheDocument();
  });
});
