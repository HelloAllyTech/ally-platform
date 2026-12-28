import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { type botPageApi } from "../api";
import { BotPageApp } from "../BotPageApp";
import { en } from "../copy/en";
import { hi } from "../copy/hi";
import { ShareLine } from "../screens/Chat";

import type { PublicBotPage, PublicSession, PublicShare } from "../types";

/** CR4 (C5-C7): an invited person's own share, small under the chat page's header. */

const share = (over: Partial<PublicShare> = {}): PublicShare => ({
  pctLeft: 60,
  usedUp: false,
  organisation: "Sunrise Mind",
  ...over,
});

describe("ShareLine", () => {
  it("28 Dec (replaces S-157): always shows the share left, not amber at 20% or more", () => {
    render(<ShareLine share={share({ pctLeft: 97 })} copy={en} />);
    expect(screen.getByTestId("bp-share")).toHaveAttribute("data-state", "ok");
    expect(screen.getByTestId("bp-share-text")).toHaveTextContent("97% of your share left");
    expect(screen.getByTestId("bp-share-bar").firstElementChild).not.toHaveClass(
      "bp-share__fill--low",
    );
  });

  it("shows the share left, rounded down, with a bar beside it (C5)", () => {
    render(<ShareLine share={share({ pctLeft: 15.75 })} copy={en} />);
    expect(screen.getByTestId("bp-share-text")).toHaveTextContent("15% of your share left");
    const bar = screen.getByTestId("bp-share-bar");
    expect(bar).toHaveAttribute("role", "meter");
    expect(bar).toHaveAttribute("aria-valuenow", "15");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAttribute("aria-valuetext", "15% of your share left");
    expect(screen.getByTestId("bp-share").textContent).not.toMatch(/\$/);
  });

  it("turns amber under 20%, with the percentage still written beside the bar", () => {
    render(<ShareLine share={share({ pctLeft: 19.99 })} copy={en} />);
    expect(screen.getByTestId("bp-share")).toHaveAttribute("data-state", "low");
    expect(screen.getByTestId("bp-share-text")).toHaveTextContent("19% of your share left");
    expect(screen.getByTestId("bp-share-bar").firstElementChild).toHaveClass("bp-share__fill--low");
  });

  it("says less than 1% when under 1% is left but it isn't used up (C6)", () => {
    render(<ShareLine share={share({ pctLeft: 0.4 })} copy={en} />);
    expect(screen.getByTestId("bp-share-text")).toHaveTextContent(
      "Less than 1% of your share left",
    );
    expect(screen.getByTestId("bp-share")).toHaveAttribute("data-state", "low");
  });

  it("is empty at 0", () => {
    render(<ShareLine share={share({ pctLeft: 0 })} copy={en} />);
    expect(screen.getByTestId("bp-share-text")).toHaveTextContent("0% of your share left");
    expect(screen.getByTestId("bp-share-bar").firstElementChild).toHaveStyle({ width: "0%" });
  });

  it("is replaced by the used-up sentence with the organisation's name (C7)", () => {
    render(<ShareLine share={share({ pctLeft: 0, usedUp: true })} copy={en} />);
    expect(screen.getByTestId("bp-share")).toHaveTextContent(
      "You've used your share for this bot. Please ask Sunrise Mind to add more.",
    );
    expect(screen.queryByTestId("bp-share-bar")).toBeNull();
  });

  it("speaks Hindi", () => {
    const { unmount } = render(<ShareLine share={share({ pctLeft: 12 })} copy={hi} />);
    expect(screen.getByTestId("bp-share-text")).toHaveTextContent("आपके हिस्से का 12% बाकी है");
    unmount();
    render(<ShareLine share={share({ usedUp: true })} copy={hi} />);
    expect(screen.getByTestId("bp-share")).toHaveTextContent(
      "कृपया और जोड़ने के लिए Sunrise Mind से कहें।",
    );
  });
});

const PAGE: PublicBotPage = {
  slug: "sunrise-mind",
  access: "invite",
  branding: {
    logoUrl: null,
    accentColour: "#0F766E",
    title: "Sunrise Mind",
    subtitle: "",
    assistantName: "Sunny",
    avatarUrl: null,
    disclaimer: "",
    footerLink: null,
    welcome: "",
  },
  suggestedQuestions: [],
  prechat: [],
  maxMessageChars: 200,
  language: "en",
  turnstileSiteKey: null,
} as unknown as PublicBotPage;

const session = (s: PublicShare | null): PublicSession => ({
  state: "ready",
  intakeDone: true,
  signedInAs: "a***@example.com",
  share: s,
});

type Api = typeof botPageApi;

const fakeApi = (sessions: PublicSession[]) => {
  const session = vi.fn();
  sessions.forEach(s => session.mockResolvedValueOnce(s));
  session.mockResolvedValue(sessions[sessions.length - 1]);
  return {
    page: vi.fn().mockResolvedValue(PAGE),
    session,
    conversation: vi.fn().mockResolvedValue({
      conversationId: "c1",
      messages: [{ id: "m1", role: "user", text: "Hi", citations: [], createdAt: "" }],
    }),
    newConversation: vi.fn(),
    listen: vi.fn().mockResolvedValue(undefined),
    send: vi.fn(async () => ({
      reply: "Sessions cost 1500.",
      citations: [],
      messageId: "m2",
      conversationId: "c1",
    })),
  } as unknown as Api & Record<string, ReturnType<typeof vi.fn>>;
};

describe("the chat page's share line", () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
  });

  it("shows a signed-in invited person their share, read again after each reply", async () => {
    const user = userEvent.setup();
    const api = fakeApi([session(share({ pctLeft: 60 })), session(share({ pctLeft: 15.2 }))]);
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    expect(await screen.findByRole("textbox")).toBeInTheDocument();
    // 28 Dec: the bar is always there for an invited person.
    expect(await screen.findByTestId("bp-share-text")).toHaveTextContent("60% of your share left");
    await user.type(screen.getByRole("textbox"), "What are your fees?");
    await user.keyboard("{Enter}");
    await screen.findByText("Sessions cost 1500.");
    await waitFor(() =>
      expect(screen.getByTestId("bp-share-text")).toHaveTextContent("15% of your share left"),
    );
    expect(screen.getByTestId("bp-share")).toHaveAttribute("data-state", "low");
    expect(api.session).toHaveBeenCalledTimes(2);
  });

  it("shows nothing to a visitor, who has no share, and never asks again", async () => {
    const user = userEvent.setup();
    const api = fakeApi([session(null)]);
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    await screen.findByText("Hi");
    expect(screen.queryByTestId("bp-share")).toBeNull();
    await user.type(screen.getByRole("textbox"), "Hello");
    await user.keyboard("{Enter}");
    await screen.findByText("Sessions cost 1500.");
    expect(screen.queryByTestId("bp-share")).toBeNull();
    expect(api.session).toHaveBeenCalledTimes(1);
  });
});
