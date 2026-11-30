import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({
  counts: undefined as undefined | { people: { whatsapp: number; whatsappLive: number } },
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetBotPageQuery: () => ({ data: undefined }),
  useGetInboxCountsQuery: () => ({ data: h.counts }),
}));
vi.mock("react-redux", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSelector: () => undefined,
}));
vi.mock("../useHomeField", () => ({ useHomeField: () => ({}) }));
vi.mock("../fields", () => ({
  Group: ({ children, testId }: { children: React.ReactNode; testId?: string }) => (
    <section data-testid={testId}>{children}</section>
  ),
  Collapsed: () => null,
  TextField: () => null,
}));
vi.mock("../sections/AccessLists", () => ({ WhatsAppAudience: () => null }));
vi.mock("../sections/PeopleLists", () => ({ WhatsAppNumbers: () => null }));
vi.mock("../sections/Website", () => ({ WebsiteGroup: () => null }));

const { ShareGroups } = await import("../sections/Share");

const show = () =>
  render(
    <MemoryRouter>
      <ShareGroups
        {...({
          bot: { id: "b1", connectors: [{ id: "c1" }] },
          home: { fields: {} },
          canEdit: true,
          canManage: true,
        } as never)}
      />
    </MemoryRouter>,
  );

describe("Share → WhatsApp: its chats (UX2 §6)", () => {
  it("links to the Inbox on WhatsApp, with who is chatting now", () => {
    h.counts = { people: { whatsapp: 4, whatsappLive: 2 } };
    show();
    const line = screen.getByTestId("whatsapp-chats");
    expect(line.textContent).toBe("See WhatsApp chats (4) · 2 live now");
    expect(screen.getByRole("link").getAttribute("href")).toBe(
      "/?section=conversations&channel=whatsapp",
    );
  });

  it("says nothing before anyone has chatted on WhatsApp", () => {
    h.counts = { people: { whatsapp: 0, whatsappLive: 0 } };
    show();
    expect(screen.queryByTestId("whatsapp-chats")).toBeNull();
  });
});
