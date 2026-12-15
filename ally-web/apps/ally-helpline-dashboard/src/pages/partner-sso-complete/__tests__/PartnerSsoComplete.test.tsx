import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PartnerSsoComplete } from "../PartnerSsoComplete";

const mockExchange = vi.fn();
const mockGetLoginStart = vi.fn();
const mockPutTerms = vi.fn();
const mockCheckAuth = vi.fn();
const mockNavigate = vi.fn();

vi.mock("@api", () => ({
  useExchangePartnerSsoCodeMutation: () => [mockExchange],
  useLazyGetPartnerSsoLoginStartQuery: () => [mockGetLoginStart],
  usePutTermsAndAgreementMutation: () => [mockPutTerms],
}));

vi.mock("@components", () => ({
  TermsAndAgreement: ({
    isOpen,
    handleAgreeButtonClick,
  }: {
    isOpen: boolean;
    handleAgreeButtonClick: () => void;
  }) =>
    isOpen ? (
      <button type="button" onClick={handleAgreeButtonClick}>
        agree-terms
      </button>
    ) : null,
}));

vi.mock("@hooks", () => ({
  useUser: () => ({ checkAuth: mockCheckAuth }),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...actual, useNavigate: () => mockNavigate };
});

const renderAt = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/auth/partner-sso/complete${search}`]}>
      <PartnerSsoComplete />
    </MemoryRouter>,
  );

describe("PartnerSsoComplete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockGetLoginStart.mockResolvedValue({ data: { loginStartUrl: null } });
  });

  it("swaps the code for a session, asks for terms, then opens the course", async () => {
    mockExchange.mockResolvedValue({
      data: { accessToken: "a", refreshToken: "r", returnTo: "/course/42", orgCode: "partner-org" },
    });
    mockPutTerms.mockResolvedValue({ data: { success: true } });
    mockCheckAuth.mockResolvedValue({ id: "u1" });

    renderAt("?code=abc");
    expect(mockExchange).toHaveBeenCalledWith({ code: "abc" });
    fireEvent.click(await screen.findByText("agree-terms"));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/course/42", { replace: true }));
    expect(mockPutTerms).toHaveBeenCalledWith({ token: "a" });
    expect(localStorage.getItem("accessToken")).toBe("a");
    // Logging out later goes back to the partner's own login.
    expect(localStorage.getItem("partnerSsoOrg")).toBe("partner-org");
  });

  it("ignores a return_to that points at another site", async () => {
    mockExchange.mockResolvedValue({
      data: { accessToken: "a", refreshToken: "r", returnTo: "//evil.com" },
    });
    mockPutTerms.mockResolvedValue({ data: { success: true } });
    mockCheckAuth.mockResolvedValue({ id: "u1" });

    renderAt("?code=abc");
    fireEvent.click(await screen.findByText("agree-terms"));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true }));
  });

  it("does not store tokens until terms are accepted", async () => {
    mockExchange.mockResolvedValue({ data: { accessToken: "a", refreshToken: "r" } });
    mockPutTerms.mockResolvedValue({ data: { success: false } });

    renderAt("?code=abc");
    fireEvent.click(await screen.findByText("agree-terms"));
    await waitFor(() => expect(mockPutTerms).toHaveBeenCalled());
    expect(localStorage.length).toBe(0);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("sends a suspended user to the suspended page", () => {
    renderAt("?error=user_suspended");
    expect(mockNavigate).toHaveBeenCalledWith("/suspended-user", { replace: true });
    expect(mockExchange).not.toHaveBeenCalled();
  });

  it("offers the partner's login again for an expired token", async () => {
    mockGetLoginStart.mockResolvedValue({
      data: { loginStartUrl: "https://portal.example.org/sso" },
    });
    renderAt("?error=expired_token&org=imha");

    expect(mockGetLoginStart).toHaveBeenCalledWith("imha");
    const retry = await screen.findByRole("link");
    expect(retry.getAttribute("href")).toBe("https://portal.example.org/sso?return_to=%2F");
  });

  it("shows no retry for an account in another org, only Ally sign-in", async () => {
    renderAt("?error=account_in_other_org&org=imha");
    expect(mockGetLoginStart).not.toHaveBeenCalled();
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByRole("button"));
    expect(mockNavigate).toHaveBeenCalledWith("/login?direct=1", { replace: true });
  });

  it("shows an error when the code has already been used", async () => {
    mockExchange.mockResolvedValue({ error: { status: 401, data: { code: "expired_token" } } });
    renderAt("?code=abc");
    await waitFor(() => expect(screen.getByRole("button")).toBeTruthy());
    expect(screen.queryByText("agree-terms")).toBeNull();
  });
});
