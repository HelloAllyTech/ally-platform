import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@src/constants/en";

import { PartnerSsoSettings } from "../PartnerSsoSettings";

const { mockQuery, mockUpdate, mockToast } = vi.hoisted(() => ({
  mockQuery: { current: {} as Record<string, unknown> },
  mockUpdate: vi.fn(),
  mockToast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("sonner", () => ({ toast: mockToast }));

vi.mock("@ally-ui-mono/ui-shared", () => ({
  Tooltip: ({ children }: any) => <>{children}</>,
}));

vi.mock("@assets", () => ({ TooltipIcon: () => <svg /> }));

vi.mock("@components", () => ({
  ToggleSwitch: ({ enabled, onChange, label, disabled }: any) => (
    <button
      type="button"
      aria-label={label}
      data-enabled={enabled}
      disabled={disabled}
      onClick={() => onChange(!enabled)}
    >
      {label}
    </button>
  ),
  Button: ({ children, onClick, disabled }: any) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
}));

vi.mock("@constants", async () => ({ en: (await import("@src/constants/en")).en }));

vi.mock("@utils", async () => await import("@src/utils/errorMessage"));

vi.mock("@api", () => ({
  useGetPartnerSsoConfigQuery: () => mockQuery.current,
  useUpdatePartnerSsoConfigMutation: () => [mockUpdate, { isLoading: false }],
}));

const t = en.partnerSso;
const PEM = "-----BEGIN PUBLIC KEY-----\nMIIB\n-----END PUBLIC KEY-----";

const config = (over: Record<string, unknown> = {}) => ({
  tenantId: "t1",
  tenantCode: "imha",
  tenantName: "IMHA",
  configured: false,
  enabled: false,
  issuer: "imha",
  publicKeys: [],
  loginStartUrl: null,
  autoCreateUsers: true,
  updatedAt: null,
  integration: {
    loginUrl: "http://api/api/v1/auth/partner-sso/imha/login",
    endSessionsUrl: "http://api/api/v1/partner-sso/imha/users/end-sessions",
    deactivateUrl: "http://api/api/v1/partner-sso/imha/users/deactivate",
    reactivateUrl: "http://api/api/v1/partner-sso/imha/users/reactivate",
    loginAudience: "ally",
    apiAudience: "ally-api",
    algorithms: ["RS256", "ES256"],
    loginTokenMaxAgeSeconds: 60,
    courseLinkExample: "http://app/course/<course-id>?org=imha",
    mobileReturnPath: "/auth/partner-sso/complete",
  },
  ...over,
});

const ok = (value: unknown = {}) => ({ unwrap: () => Promise.resolve(value) });

describe("PartnerSsoSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQuery.current = { data: config(), isLoading: false, isError: false };
    mockUpdate.mockReturnValue(ok());
  });

  it("will not turn on until a key is saved", () => {
    render(<PartnerSsoSettings tenantId="t1" />);
    const toggle = screen.getByRole("button", { name: t.switchLabel });
    expect(toggle.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(t.switchNeedsKey)).toBeTruthy();
  });

  it("saves the keys, login page and account creation together", async () => {
    render(<PartnerSsoSettings tenantId="t1" />);
    fireEvent.change(screen.getByLabelText(`${t.keysLabel} 1`), { target: { value: ` ${PEM} ` } });
    fireEvent.change(screen.getByLabelText(t.loginStartLabel), {
      target: { value: "https://portal.example.org/ally" },
    });
    fireEvent.click(screen.getByRole("button", { name: t.autoCreateLabel }));
    fireEvent.click(screen.getByRole("button", { name: en.common.save }));

    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith({
        tenantId: "t1",
        body: {
          publicKeys: [PEM],
          loginStartUrl: "https://portal.example.org/ally",
          autoCreateUsers: false,
        },
      }),
    );
    expect(mockToast.success).toHaveBeenCalledWith(t.saved);
  });

  it("refuses to save a private key", () => {
    render(<PartnerSsoSettings tenantId="t1" />);
    fireEvent.change(screen.getByLabelText(`${t.keysLabel} 1`), {
      target: { value: "-----BEGIN PRIVATE KEY-----\nabc" },
    });
    expect(screen.getByText(t.privateKeyWarning)).toBeTruthy();
    expect(screen.getByRole("button", { name: en.common.save }).hasAttribute("disabled")).toBe(
      true,
    );
  });

  it("turns on at once when a key is saved", async () => {
    mockQuery.current = {
      data: config({
        configured: true,
        publicKeys: [
          { id: "key-1", fingerprint: "abcd", addedAt: "2026-12-14T00:00:00Z", pem: PEM },
        ],
      }),
      isLoading: false,
    };
    render(<PartnerSsoSettings tenantId="t1" />);
    expect(screen.getByText(/abcd/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.switchLabel }));
    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith({ tenantId: "t1", body: { enabled: true } }),
    );
  });

  it("allows at most two keys", () => {
    render(<PartnerSsoSettings tenantId="t1" />);
    fireEvent.click(screen.getByText(t.addKey));
    expect(screen.getByLabelText(`${t.keysLabel} 2`)).toBeTruthy();
    expect(screen.queryByText(t.addKey)).toBeNull();
  });

  it("shows the server's reason when a save is refused", async () => {
    mockUpdate.mockReturnValue({
      unwrap: () => Promise.reject({ data: { message: "RSA keys must be at least 2048 bits" } }),
    });
    render(<PartnerSsoSettings tenantId="t1" />);
    fireEvent.change(screen.getByLabelText(`${t.keysLabel} 1`), { target: { value: PEM } });
    fireEvent.click(screen.getByRole("button", { name: en.common.save }));
    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith("RSA keys must be at least 2048 bits"),
    );
  });

  it("lists what the partner needs", () => {
    render(<PartnerSsoSettings tenantId="t1" />);
    expect(screen.getByText(config().integration.loginUrl)).toBeTruthy();
    expect(screen.getByText("ally-api")).toBeTruthy();
    expect(screen.getByText("RS256, ES256")).toBeTruthy();
  });

  it("says so when the settings cannot be loaded", () => {
    mockQuery.current = { data: undefined, isLoading: false, isError: true };
    render(<PartnerSsoSettings tenantId="t1" />);
    expect(screen.getByText(t.loadFailed)).toBeTruthy();
  });
});
