import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PublicDirectory } from "../PublicDirectory";

const renderAt = () =>
  render(
    <MemoryRouter initialEntries={["/d/some-collection"]}>
      <Routes>
        <Route path="/d/:slug" element={<PublicDirectory />} />
      </Routes>
    </MemoryRouter>,
  );

describe("PublicDirectory landmark", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is a main while it loads", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined)),
    );
    renderAt();
    const mains = screen.getAllByRole("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]).toContainElement(screen.getByRole("status"));
  });

  it("is a main when the collection is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve({ ok: false })),
    );
    renderAt();
    await waitFor(() => expect(screen.getByTestId("public-directory-missing")).toBeInTheDocument());
    const mains = screen.getAllByRole("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]).toBe(screen.getByTestId("public-directory-missing"));
  });
});
