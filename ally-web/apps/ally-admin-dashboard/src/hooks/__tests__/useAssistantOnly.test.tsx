import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Q = { data: unknown; isLoading: boolean; isError: boolean };
const state = vi.hoisted(() => ({
  permissions: { data: undefined, isLoading: false, isError: false } as Q,
  features: { data: undefined, isLoading: false, isError: false } as Q,
}));
vi.mock("@api", () => ({
  useGetPermissionsQuery: () => state.permissions,
  useGetFeatureTogglesQuery: () => state.features,
  useGetUserPreferencesQuery: () => ({ data: undefined, isLoading: false }),
  useGetCharacterLibraryEnabledQuery: () => ({ data: false }),
}));
const SIDEBAR_ITEMS = { WHATSAPP_BOT: "whatsapp-bot" };
vi.mock("@constants", () => ({
  SIDEBAR_ITEMS: { WHATSAPP_BOT: "whatsapp-bot" },
  OrgToggle: { CHARACTER_LIBRARY: "character_library" },
}));
vi.mock("../canReadPrefs", () => ({ canReadPrefs: () => false }));
// One nav item per permission held; an assistant's team member holds only Assistants.
vi.mock("@utils/navigation", () => ({
  deriveNavigationItems: ({ permissions }: { permissions: string[] }) =>
    permissions.map(p => ({ id: p })),
}));

// eslint-disable-next-line import/first
import { useAssistantOnly } from "../useAssistantOnly";

const answered = (data: unknown): Q => ({ data, isLoading: false, isError: false });

beforeEach(() => {
  state.permissions = answered(["dashboard"]);
  state.features = answered([]);
});

describe("useAssistantOnly", () => {
  it("is ready, and not assistant-only, for someone with other pages", () => {
    expect(renderHook(() => useAssistantOnly()).result.current).toEqual({
      ready: true,
      assistantOnly: false,
    });
  });

  it("is assistant-only for someone whose one page is Assistants", () => {
    state.permissions = answered([SIDEBAR_ITEMS.WHATSAPP_BOT]);
    expect(renderHook(() => useAssistantOnly()).result.current.assistantOnly).toBe(true);
  });

  it("never decides while a failed read is retried: no data, not loading, no error (Hub audit #3)", () => {
    // RTK Query mid-retry after a failure. The empty permission list used to read as
    // "assistant-only", and a reload during an outage sent everyone to Assistants.
    state.permissions = { data: undefined, isLoading: false, isError: false };
    expect(renderHook(() => useAssistantOnly()).result.current).toEqual({
      ready: false,
      assistantOnly: false,
    });
    state.permissions = answered(["dashboard"]);
    state.features = { data: undefined, isLoading: false, isError: true };
    expect(renderHook(() => useAssistantOnly()).result.current.assistantOnly).toBe(false);
  });
});
