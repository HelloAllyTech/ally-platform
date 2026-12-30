import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

/**
 * FX21 TA-4: Share → Who can use it offered only "Only people I add", though the platform allowed
 * public pages. With public pages allowed it offers "Anyone with the link", asks first, then saves
 * the page's access; and it shows the current choice.
 */
const h = vi.hoisted(() => ({ save: vi.fn(), update: vi.fn(), page: undefined as unknown }));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useMarkChecklistMutation: () => [vi.fn()],
  useGetAccessListQuery: () => ({ data: [], isError: false }),
  useAddAccessEntriesMutation: () => [vi.fn(), { isLoading: false }],
  useRemoveAccessEntryMutation: () => [vi.fn()],
  useUpdateChatbotMutation: () => [h.update],
  useGetBotPageQuery: () => ({ data: h.page }),
  useSaveHomeFieldMutation: () => [
    (args: unknown) => ({ unwrap: () => Promise.resolve(h.save(args) ?? {}) }),
  ],
  chatbotsApi: { util: { updateQueryData: vi.fn(() => ({ type: "patched" })) } },
}));
vi.mock("react-redux", () => ({ useDispatch: () => vi.fn() }));

/* eslint-disable import/first */
import { TF1_COPY } from "../copy/tf1";
import { WhoMayChat } from "../sections/WhoMayChat";
/* eslint-enable import/first */

const props = (pageAccess: string) =>
  ({
    bot: { id: "b1", accessMode: "listed", name: "Saathi" },
    home: { fields: { pageAccess: { value: pageAccess, version: "v1" } } },
    canEdit: true,
    canManage: true,
    go: vi.fn(),
  }) as never;

describe("Who can use it: Anyone with the link (FX21 TA-4)", () => {
  it("is offered while the platform allows public pages, and asks before opening the page", () => {
    h.page = { saved: false, publicAllowed: true };
    h.save.mockClear();
    render(<WhoMayChat {...props("invite")} />);
    expect(screen.getByLabelText(/Only people I add/)).toBeChecked();
    const open = screen.getByRole("radio", { name: new RegExp(`^${TF1_COPY.access.publicOpen}`) });
    expect(open).not.toBeChecked();
    expect(open).not.toBeDisabled();
    fireEvent.click(open);
    // Nothing saved on one click.
    expect(h.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: TF1_COPY.access.publicConfirmYes }));
    expect(h.save).toHaveBeenCalledWith(
      expect.objectContaining({ field: "pageAccess", value: "public" }),
    );
  });

  it("Cancel keeps invite only", () => {
    h.page = { saved: false, publicAllowed: true };
    h.save.mockClear();
    render(<WhoMayChat {...props("invite")} />);
    fireEvent.click(
      screen.getByRole("radio", { name: new RegExp(`^${TF1_COPY.access.publicOpen}`) }),
    );
    fireEvent.click(screen.getByRole("button", { name: TF1_COPY.access.publicConfirmNo }));
    expect(h.save).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Only people I add/)).toBeChecked();
  });

  it("shows a public page as the current choice", () => {
    h.page = { saved: false, publicAllowed: true };
    render(<WhoMayChat {...props("public")} />);
    expect(
      screen.getByRole("radio", { name: new RegExp(`^${TF1_COPY.access.publicOpen}`) }),
    ).toBeChecked();
    expect(screen.getByTestId("who-can-chat-line").textContent).toBe(TF1_COPY.access.public);
  });

  it("isn't offered while the platform keeps public pages off", () => {
    h.page = { saved: false, publicAllowed: false };
    render(<WhoMayChat {...props("invite")} />);
    expect(
      screen.queryByRole("radio", { name: new RegExp(`^${TF1_COPY.access.publicOpen}`) }),
    ).toBeNull();
  });
});
