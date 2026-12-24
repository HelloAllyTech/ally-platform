import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { IdeaPage } from "../home/IdeaPage";
import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

/**
 * Chunk 10i: the owner deletes a note for good from the ⋯ beside Details. The item shows only when
 * ally-be says the note can go (`canDelete`), asks first in a danger modal, and after deleting goes
 * back to Hub Home with "Idea deleted".
 */
const api = vi.hoisted(() => ({
  canDelete: { current: true as boolean | undefined },
  canClose: { current: undefined as boolean | undefined },
  state: { current: "not_started" },
  remove: vi.fn(),
  act: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("sonner", () => ({ toast }));

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
}));
vi.mock("@api/productHubIdeas", () => ({
  useGetHubIdeasQuery: () => ({ data: [] }),
  useDeleteHubIdeaMutation: () => [api.remove, { isLoading: false }],
  useHubIdeaActionMutation: () => [api.act, { isLoading: false }],
  useGetHubIdeaQuery: () => ({
    data: {
      idea: {
        id: "i-1",
        title: "Quiz export",
        type: null,
        area: null,
        state: api.state.current,
        createdAt: "2026-12-01T00:00:00Z",
      },
      links: [],
      similar: [],
      opportunity: null,
      canDelete: api.canDelete.current,
      canClose: api.canClose.current,
    },
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("../home/IdeaInterview", () => ({
  IdeaInterview: () => null,
  InterviewComposer: () => null,
  useInterview: () => ({ data: undefined }),
}));
vi.mock("../home/CaseSoFar", () => ({ CaseProgress: () => null, CaseSoFar: () => null }));
vi.mock("../home/IdeaPieces", () => ({ IdeaPieces: () => null }));
vi.mock("../home/IdeaParts", () => ({
  IdeaFacts: () => null,
  IdeaLink: () => null,
  IdeaStatusChip: () => null,
  SimilarIdeas: () => null,
}));

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/product-hub/ideas/i-1"]}>
      <Routes>
        <Route path="/product-hub/ideas/:id" element={<IdeaPage />} />
        <Route path="/product-hub" element={<p>Hub Home</p>} />
      </Routes>
    </MemoryRouter>,
  );

const openMenu = () =>
  fireEvent.click(
    within(screen.getByTestId("idea-menu")).getByRole("button", { name: "More actions" }),
  );

const openDialog = () => {
  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete idea" }));
};

beforeEach(() => {
  api.canDelete.current = true;
  api.canClose.current = undefined;
  api.state.current = "not_started";
  api.remove.mockReset();
  api.act.mockReset();
  toast.success.mockReset();
  toast.error.mockReset();
});

describe("closing an idea in interview (hub-fixes 12-10)", () => {
  it("offers Close idea when ally-be allows it, and says where the idea really is", async () => {
    api.state.current = "in_interview";
    api.canClose.current = true;
    api.act.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    renderPage();
    expect(screen.getByTestId("idea-meta").textContent).toBe("Idea · in interview");
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Close idea" }));
    expect(api.act).toHaveBeenCalledWith({ id: "i-1", action: "close" });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Idea closed. Anything waiting on it was withdrawn.",
      ),
    );
  });

  it("shows ally-be's reason when closing is refused", async () => {
    api.canClose.current = true;
    api.act.mockReturnValue({
      unwrap: () => Promise.reject({ data: { message: "This idea is an Opportunity now." } }),
    });
    renderPage();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Close idea" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("This idea is an Opportunity now."),
    );
  });
});

describe("deleting an idea (chunk 10i)", () => {
  it("offers Delete idea in the ⋯ beside Details, in danger style, when ally-be allows it", () => {
    renderPage();
    expect(screen.getByRole("button", { name: /Details/ })).toBeTruthy();
    openMenu();
    const item = screen.getByRole("menuitem", { name: "Delete idea" });
    expect(item.getAttribute("data-variant")).toBe("danger");
  });

  it.each([false, undefined])("shows no ⋯ when canDelete is %s", value => {
    api.canDelete.current = value;
    renderPage();
    expect(screen.queryByTestId("idea-menu")).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Delete idea" })).toBeNull();
  });

  it("asks first in a danger modal, and Cancel deletes nothing", () => {
    renderPage();
    openDialog();
    expect(screen.getByRole("heading", { name: "Delete this idea?" })).toBeTruthy();
    expect(screen.getByTestId("idea-delete-dialog").textContent).toBe(
      "Its chat, answers and pieces are removed for good. This can't be undone.",
    );
    const del = screen.getByRole("button", { name: "Delete" });
    // The design-system dialog draws its confirm button as the danger kind.
    expect(del).toHaveAttribute("data-variant", "danger");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.remove).not.toHaveBeenCalled();
  });

  it("deletes, goes back to Hub Home and says Idea deleted", async () => {
    api.remove.mockReturnValue({ unwrap: () => Promise.resolve(undefined) });
    renderPage();
    openDialog();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.getByText("Hub Home")).toBeTruthy());
    expect(api.remove).toHaveBeenCalledWith("i-1");
    expect(toast.success).toHaveBeenCalledWith("Idea deleted");
  });

  it("stays on the note and says why when ally-be refuses", async () => {
    api.remove.mockReturnValue({
      unwrap: () =>
        Promise.reject({
          status: 409,
          data: { message: "This note became an Opportunity, so it can't be deleted." },
        }),
    });
    renderPage();
    openDialog();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "This note became an Opportunity, so it can't be deleted.",
      ),
    );
    expect(screen.queryByText("Hub Home")).toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
