import React from "react";

import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

import CustomMarkdown from "../CustomMarkdown";

vi.mock("@utils", () => ({
  getKeyFromIndex: (i: number, p: string) => `${p}-${i}`,
}));

describe("CustomMarkdown", () => {
  it("renders unmatched bold markers as plain text without duplicating the trailing text", () => {
    render(<CustomMarkdown content="Before **unfinished marker" />);

    expect(screen.getByText("Before **unfinished marker")).toBeInTheDocument();
  });
});
