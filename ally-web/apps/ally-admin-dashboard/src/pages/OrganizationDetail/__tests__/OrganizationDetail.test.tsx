import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@src/constants";

import OrganizationDetail from "../OrganizationDetail";

// Stable references on purpose: the page re-runs effects when `data` or the lazy trigger change
// identity, so a mock that builds fresh ones each render would loop forever.
const { mockFeatures, mockAllyOrgAccess, mockTenantQuery, mockPlatformAdmin, mockRestricted } =
  vi.hoisted(() => ({
    mockPlatformAdmin: { current: false },
    mockRestricted: { current: null as string[] | null },
    mockFeatures: { current: [] as string[] },
    // Whether this viewer holds the ally_guide_org toggle AND the view permission (see useAllyGuideAccess).
    mockAllyOrgAccess: { current: false },
    mockTenantQuery: [
      () => undefined,
      { data: { id: "tenant-uuid", name: "Acme", code: "acme", userCount: 3 }, isLoading: false },
    ] as const,
  }));

vi.mock("react-redux", () => ({
  useSelector: (select: (state: unknown) => unknown) =>
    select({
      user: {
        features: mockFeatures.current,
        user: { restrictedTenantIds: mockRestricted.current },
      },
    }),
}));

const orgTab = (id: string) => document.getElementById(`org-detail-tab-${id}`) as HTMLElement;
const queryOrgTab = (id: string) => document.getElementById(`org-detail-tab-${id}`);

// The real copy, without the real `@constants` barrel (see TextHelplineSettings.test.tsx).
vi.mock("@constants", async () => ({
  en: (await import("@src/constants/en")).en,
  ROUTES: { USER_MANAGEMENT: "/user-management" },
  FeatureToggleKey: { ORG_DETAIL_CONTENT_TABS: "org_detail_content_tabs" },
}));

vi.mock("@api", () => {
  const trigger = vi.fn();
  const mutation = () => [trigger];
  return {
    useDisablePathMutation: mutation,
    useDisableSimulationMutation: mutation,
    useEnablePathMutation: mutation,
    useEnableSimulationMutation: mutation,
    useEnableCaseMutation: mutation,
    useDisableCaseMutation: mutation,
    useAddTracksToTenantMutation: mutation,
    useRemoveTracksFromTenantMutation: mutation,
    useLazyGetTenantByIdQuery: () => mockTenantQuery,
    useLazyGetSimulationsQuery: () => [vi.fn()],
    useLazyGetScenarioPathsQuery: () => [vi.fn()],
    useLazyGetScenarioCasesQuery: () => [vi.fn()],
    useLazyGetTracksQuery: () => [vi.fn()],
  };
});

vi.mock("@hooks", () => ({
  useAllyGuideAccess: () => ({ canViewOrg: mockAllyOrgAccess.current }),
  useIsPlatformAdmin: () => mockPlatformAdmin.current,
}));

vi.mock("@assets", () => ({ ArrowDown: () => <svg />, Dot: () => <svg /> }));
vi.mock("@utils", () => ({
  hasFeature: (features: string[] = [], key: string) => features.includes(key),
}));

vi.mock("@components", () => {
  const stub = (name: string) => () => <div data-testid={`stub-${name}`} />;
  return {
    OrganizationDetailLoader: stub("loader"),
    BulkAccessBar: stub("bulk-access"),
    SimulationsTab: stub("simulations"),
    PathTab: stub("path"),
    ScribeSettings: stub("scribe"),
    SimulationsSettings: stub("simulation-settings"),
    CasesTab: stub("cases"),
    CoursesTab: stub("courses"),
    GroupsTab: stub("groups"),
    BadgesTab: stub("badges"),
    AllyOrgTab: ({ tenantId }: { tenantId: string }) => (
      <div data-testid="ally-org-tab">{tenantId}</div>
    ),
    TextHelplineSettings: ({ tenantId }: { tenantId: string }) => (
      <div data-testid="text-helpline-settings">{tenantId}</div>
    ),
    BrandingSettings: ({ tenantId }: { tenantId: string }) => (
      <div data-testid="branding-settings">{tenantId}</div>
    ),
    PartnerSsoSettings: ({ tenantId }: { tenantId: string }) => (
      <div data-testid="partner-sso-settings">{tenantId}</div>
    ),
  };
});

const renderAt = (search = "") =>
  render(
    <MemoryRouter initialEntries={[`/user-management/organization/acme${search}`]}>
      <Routes>
        <Route path="/user-management/organization/:id" element={<OrganizationDetail />} />
      </Routes>
    </MemoryRouter>,
  );

describe("OrganizationDetail — Text helpline tab", () => {
  it("is labelled from the admin copy", () => {
    expect(en.userManagement.textHelpline).toBe("Text helpline");
  });

  it("is offered to every platform admin, not behind the content-tabs toggle", () => {
    mockFeatures.current = [];
    renderAt();

    expect(orgTab("textHelpline")).toHaveTextContent("Text helpline");
    // The toggle-gated content tabs are hidden for the same viewer, so this is a real contrast.
    expect(queryOrgTab("path")).not.toBeInTheDocument();
  });

  it("opens from the ?tab= parameter with the organisation id from the route", () => {
    renderAt("?tab=textHelpline");

    expect(screen.getByTestId("text-helpline-settings")).toHaveTextContent("acme");
  });

  it("opens when the tab is clicked", () => {
    renderAt();
    expect(screen.queryByTestId("text-helpline-settings")).not.toBeInTheDocument();

    fireEvent.click(orgTab("textHelpline"));

    expect(screen.getByTestId("text-helpline-settings")).toHaveTextContent("acme");
    expect(orgTab("textHelpline")).toHaveAttribute("aria-selected", "true");
  });
});

describe("OrganizationDetail — Branding tab", () => {
  it("is labelled from the admin copy", () => {
    expect(en.orgBranding.tabLabel).toBe("Branding");
  });

  it("is offered to every platform admin who can open the organization", () => {
    mockFeatures.current = [];
    renderAt();

    expect(orgTab("branding")).toHaveTextContent("Branding");
    expect(queryOrgTab("path")).not.toBeInTheDocument();
  });

  it("opens from the ?tab= parameter with the organisation id from the route", () => {
    renderAt("?tab=branding");

    expect(screen.getByTestId("branding-settings")).toHaveTextContent("acme");
  });
});

describe("OrganizationDetail — Ally tab", () => {
  beforeEach(() => {
    mockFeatures.current = [];
    mockAllyOrgAccess.current = false;
  });

  it("is labelled from the admin copy", () => {
    expect(en.allyConsole.org.tabLabel).toBe("Ally");
  });

  it("is not offered to an admin without the ally_guide_org toggle and the view permission", () => {
    renderAt();

    expect(queryOrgTab("ally")).not.toBeInTheDocument();
  });

  it("is offered once the toggle and permission are both held", () => {
    mockAllyOrgAccess.current = true;
    renderAt();

    expect(orgTab("ally")).toHaveTextContent("Ally");
  });

  it("is its own gate: neither the content-tabs toggle nor the other tabs bring it in", () => {
    mockFeatures.current = ["org_detail_content_tabs"];
    renderAt();

    // The content tabs are there for this viewer; the Ally tab is not.
    expect(orgTab("path")).toBeInTheDocument();
    expect(queryOrgTab("ally")).not.toBeInTheDocument();
  });

  it("does not need the content-tabs toggle to be offered", () => {
    mockAllyOrgAccess.current = true;
    mockFeatures.current = [];
    renderAt();

    expect(orgTab("ally")).toBeInTheDocument();
    expect(queryOrgTab("path")).not.toBeInTheDocument();
  });

  it("opens from ?tab=ally with the organisation id from the route", () => {
    mockAllyOrgAccess.current = true;
    renderAt("?tab=ally");

    expect(screen.getByTestId("ally-org-tab")).toHaveTextContent("acme");
    expect(orgTab("ally")).toHaveAttribute("aria-selected", "true");
  });

  it("opens when the tab is clicked", () => {
    mockAllyOrgAccess.current = true;
    renderAt();
    expect(screen.queryByTestId("ally-org-tab")).not.toBeInTheDocument();

    fireEvent.click(orgTab("ally"));

    expect(screen.getByTestId("ally-org-tab")).toHaveTextContent("acme");
  });

  it("does not render the tab's content for a link to it when access is missing", () => {
    mockAllyOrgAccess.current = false;
    renderAt("?tab=ally");

    // The link falls back to the first tab the viewer has, never to someone else's Ally profile.
    expect(screen.queryByTestId("ally-org-tab")).not.toBeInTheDocument();
    expect(orgTab("simulations")).toHaveAttribute("aria-selected", "true");
  });
});

describe("OrganizationDetail — Partner sign-on tab", () => {
  beforeEach(() => {
    mockPlatformAdmin.current = false;
    mockRestricted.current = null;
  });

  it("is not offered to an admin who is not a platform admin", () => {
    renderAt();
    expect(queryOrgTab("partnerSso")).toBeNull();
  });

  it("is not offered to a platform admin restricted to some organizations", () => {
    mockPlatformAdmin.current = true;
    mockRestricted.current = ["tenant-uuid"];
    renderAt("?tab=partnerSso");
    expect(queryOrgTab("partnerSso")).toBeNull();
    expect(screen.queryByTestId("partner-sso-settings")).toBeNull();
  });

  it("is offered to an unrestricted platform admin, labelled from the admin copy", () => {
    mockPlatformAdmin.current = true;
    renderAt();
    expect(orgTab("partnerSso").textContent).toBe(en.partnerSso.tabLabel);
  });

  it("opens from ?tab=partnerSso with the organisation id from the route", () => {
    mockPlatformAdmin.current = true;
    renderAt("?tab=partnerSso");
    expect(screen.getByTestId("partner-sso-settings").textContent).toBe("acme");
  });
});
