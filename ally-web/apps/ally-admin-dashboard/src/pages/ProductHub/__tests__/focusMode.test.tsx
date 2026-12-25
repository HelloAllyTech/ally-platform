import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { FocusMode } from "../needs-you/FocusMode";

const flag = () => document.documentElement.hasAttribute("data-hub-focus");
const button = () => screen.getByTestId("decisions-full-screen");

const renderIt = () =>
  render(
    <MemoryRouter initialEntries={["/needs-you"]}>
      <Routes>
        <Route element={<FocusMode />}>
          <Route
            path="/needs-you"
            element={
              <>
                <Link to="/needs-you/card">Context</Link>
                <input aria-label="answer" />
              </>
            }
          />
          <Route path="/needs-you/card" element={<Link to="/home">Home</Link>} />
        </Route>
        <Route path="/home" element={<p>home</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("Decisions, full screen", () => {
  it("turns on and off from its button", () => {
    renderIt();
    expect(flag()).toBe(false);
    fireEvent.click(button());
    expect(flag()).toBe(true);
    expect(button().textContent).toBe("Exit full screen");
    fireEvent.click(button());
    expect(flag()).toBe(false);
  });

  it("Escape leaves it, but not while typing", () => {
    renderIt();
    fireEvent.click(button());
    fireEvent.keyDown(screen.getByLabelText("answer"), { key: "Escape" });
    expect(flag()).toBe(true);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(flag()).toBe(false);
  });

  it("stays on between Decisions pages and ends on leaving them", () => {
    renderIt();
    fireEvent.click(button());
    fireEvent.click(screen.getByText("Context"));
    expect(flag()).toBe(true);
    fireEvent.click(screen.getByText("Home"));
    expect(flag()).toBe(false);
  });
});
