import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resolveSignIn } from "../../../utils/orgSelection";
import { OrgPickerHost } from "../OrgPickerHost";

const mockSelect = vi.fn();
const mockToastError = vi.fn();

vi.mock("@api", () => ({
  useSelectOrganisationMutation: () => [mockSelect],
}));

vi.mock("sonner", () => ({ toast: { error: (m: string) => mockToastError(m) } }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@ally-ui-mono/ui-shared", () => ({
  ComposedModal: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
  ModalBody: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const choice = {
  requiresOrgSelection: true as const,
  selectionToken: "ticket",
  organisations: [
    { tenantId: "org-a", name: "Riverside Wellness", code: "riverside" },
    { tenantId: "org-b", name: "Bright Path", code: "brightpath" },
  ],
};

describe("OrgPickerHost", () => {
  beforeEach(() => {
    mockSelect.mockReset();
    mockToastError.mockReset();
  });

  it("is not shown for a one-organisation sign-in, which resolves to its tokens", async () => {
    render(<OrgPickerHost />);
    const tokens = { accessToken: "a", refreshToken: "r" };
    await expect(resolveSignIn(tokens)).resolves.toBe(tokens);
    expect(screen.queryByTestId("org-picker")).toBeNull();
  });

  it("lists the organisations and signs in to the one picked", async () => {
    mockSelect.mockResolvedValue({ data: { accessToken: "b", refreshToken: "rb" } });
    render(<OrgPickerHost />);
    let result: Promise<unknown> = Promise.resolve();
    act(() => {
      result = resolveSignIn(choice);
    });
    expect(await screen.findByText("Riverside Wellness")).toBeTruthy();
    fireEvent.click(screen.getByText("Bright Path"));

    await expect(result).resolves.toEqual({ accessToken: "b", refreshToken: "rb" });
    expect(mockSelect).toHaveBeenCalledWith({ selectionToken: "ticket", tenantId: "org-b" });
    await waitFor(() => expect(screen.queryByTestId("org-picker")).toBeNull());
  });

  it("resolves to nothing when the person cancels", async () => {
    render(<OrgPickerHost />);
    let result: Promise<unknown> = Promise.resolve();
    act(() => {
      result = resolveSignIn(choice);
    });
    fireEvent.click(await screen.findByText("auth.orgPicker.cancel"));
    await expect(result).resolves.toBeNull();
    expect(mockSelect).not.toHaveBeenCalled();
  });

  it("says why when the pick fails (an expired ticket), and resolves to nothing", async () => {
    mockSelect.mockResolvedValue({
      error: { status: 401, data: { message: "This sign-in has expired. Please sign in again." } },
    });
    render(<OrgPickerHost />);
    let result: Promise<unknown> = Promise.resolve();
    act(() => {
      result = resolveSignIn(choice);
    });
    fireEvent.click(await screen.findByText("Riverside Wellness"));
    await expect(result).resolves.toBeNull();
    expect(mockToastError).toHaveBeenCalledWith("This sign-in has expired. Please sign in again.");
  });
});

describe("resolveSignIn without a picker on the page", () => {
  it("cannot finish a several-organisation sign-in", async () => {
    await expect(resolveSignIn(choice)).resolves.toBeNull();
  });
});
