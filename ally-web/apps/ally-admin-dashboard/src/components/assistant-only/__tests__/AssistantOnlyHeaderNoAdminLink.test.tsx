import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

import { AssistantOnlyHeader } from "../AssistantOnlyHeader";

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<typeof import("@api")>()),
  // The Demos icon is for one account: these tests have none.
  useGetDemosAccessQuery: () => ({ data: { allowed: false } }),
  useGetMyCreditsQuery: () => ({ data: { accountId: null, budgets: [] } }),
  useGetFeatureTogglesQuery: () => ({ data: [] }),
}));
vi.mock("@hooks", () => ({
  useUser: () => ({ user: { email: "asha@clinic.example" }, logout: vi.fn() }),
}));

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AssistantOnlyHeader />
    </MemoryRouter>,
  );

describe("AssistantOnlyHeader never links out to Ally admin", () => {
  it.each([
    "/assistants",
    "/assistants/new",
    "/assistants/new/3ca28ccf-31aa-4969-bdf5-b1437f42e9e6",
    "/assistants/3ca28ccf-31aa-4969-bdf5-b1437f42e9e6",
    "/account/credits",
  ])("on %s, every link it carries stays in the assistants area", path => {
    renderAt(path);
    expect(screen.queryByRole("link", { name: /ally admin/i })).not.toBeInTheDocument();
    for (const link of within(screen.getByTestId("assistant-only-header")).queryAllByRole("link")) {
      expect(link.getAttribute("href")).toMatch(/^\/assistants(\/|\?|$)/);
    }
    expect(screen.getByTestId("corner-menu-button")).toBeInTheDocument();
  });
});
