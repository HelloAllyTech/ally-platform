import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

// eslint-disable-next-line import/first
import { BookStart } from "../BookStart";

describe("BookStart: a new good bot's first choice (Good Bots phase 3)", () => {
  const show = (props: Partial<React.ComponentProps<typeof BookStart>> = {}) =>
    render(
      <BookStart
        busy={false}
        problem={null}
        onScratch={vi.fn()}
        renderTemplates={back => (
          <button type="button" onClick={back}>
            templates
          </button>
        )}
        {...props}
      />,
    );

  it("offers a template, from scratch and Set up with forms", () => {
    const onForms = vi.fn();
    const onScratch = vi.fn();
    show({ onForms, onScratch });
    fireEvent.click(screen.getByTestId("book-start-forms"));
    expect(onForms).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("book-start-scratch"));
    expect(onScratch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("book-start-template"));
    expect(screen.getByRole("button", { name: "templates" })).toBeTruthy();
  });

  it("has no forms choice where the caller offers none", () => {
    show();
    expect(screen.queryByTestId("book-start-forms")).toBeNull();
  });

  it("opens on the templates for a template picked before signing in, with a way back", () => {
    show({ initialView: "template" });
    fireEvent.click(screen.getByRole("button", { name: "templates" }));
    expect(screen.getByTestId("book-start")).toBeTruthy();
  });
});
