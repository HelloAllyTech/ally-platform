import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { BotPageApiError, type botPageApi } from "../api";
import { BotPageApp } from "../BotPageApp";
import type { PublicBotPage, PublicSession } from "../types";

const PAGE: PublicBotPage = {
  slug: "sunrise-mind",
  access: "invite",
  branding: {
    logoUrl: null,
    accentColour: "#0F766E",
    title: "Sunrise Mind",
    assistantName: "Sunny",
  } as never,
  suggestedQuestions: [],
  prechat: [],
  maxMessageChars: 200,
  language: "en",
  turnstileSiteKey: null,
  whatsapp: { signIn: true, chatLink: "https://wa.me/919800000001" },
};

const LINK = `https://wa.me/919800000000?text=${encodeURIComponent("Verify my number · K7F2QX")}`;

type Api = typeof botPageApi;

function fakeApi(page: PublicBotPage = PAGE) {
  return {
    page: vi.fn().mockResolvedValue(page),
    session: vi.fn(
      async () => ({ state: "needs_email", intakeDone: false, signedInAs: null }) as PublicSession,
    ),
    waStart: vi.fn().mockResolvedValue({ link: LINK, code: "K7F2QX", expiresInSeconds: 600 }),
    waStatus: vi.fn().mockResolvedValue({ state: "waiting" }),
    conversation: vi.fn().mockResolvedValue({ conversationId: null, messages: [] }),
    listen: vi.fn().mockResolvedValue(undefined),
  } as unknown as Api & Record<string, ReturnType<typeof vi.fn>>;
}

/** WA-C §4: "Continue with WhatsApp" on an invite page that lists phones. */
describe("Signing in by WhatsApp", () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
    window.open = vi.fn() as never;
  });

  it("opens WhatsApp with the ready message, waits, and moves on by itself", async () => {
    const user = userEvent.setup({ advanceTimers: ms => vi.advanceTimersByTime(ms) });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = fakeApi();
    api.waStatus.mockResolvedValueOnce({ state: "waiting" }).mockResolvedValue({
      state: "ready",
      intakeDone: true,
      signedInAs: "•••• 2222",
      signedInName: "Rohan",
    });
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    await user.click(await screen.findByRole("button", { name: "Start" }));
    expect(await screen.findByRole("link", { name: "Chat on WhatsApp instead" })).toHaveAttribute(
      "href",
      "https://wa.me/919800000001",
    );

    await user.click(screen.getByTestId("bp-wa-continue"));
    expect(api.waStart).toHaveBeenCalledWith("sunrise-mind");
    expect(window.open).toHaveBeenCalledWith(LINK, "_blank", "noopener");
    await screen.findByRole("heading", { name: "Send the message in WhatsApp" });
    expect(screen.getByTestId("bp-wa-open")).toHaveAttribute("href", LINK);

    await vi.advanceTimersByTimeAsync(4100);
    expect(await screen.findByTestId("bp-wa-in")).toHaveTextContent("You're in, Rohan");
    await vi.advanceTimersByTimeAsync(1300);
    await waitFor(() => expect(api.conversation).toHaveBeenCalled());
    vi.useRealTimers();
  });

  it("says when the code ran out, and starts again", async () => {
    const user = userEvent.setup({ advanceTimers: ms => vi.advanceTimersByTime(ms) });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = fakeApi();
    api.waStart.mockResolvedValue({ link: LINK, code: "K7F2QX", expiresInSeconds: 3 });
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    await user.click(await screen.findByRole("button", { name: "Start" }));
    await user.click(await screen.findByTestId("bp-wa-continue"));
    await screen.findByRole("heading", { name: "Send the message in WhatsApp" });
    await vi.advanceTimersByTimeAsync(4100);
    expect(await screen.findByRole("alert")).toHaveTextContent("That took too long");
    await user.click(screen.getByRole("button", { name: "Continue with WhatsApp" }));
    expect(api.waStart).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("shows no WhatsApp button where the page doesn't offer it", async () => {
    const user = userEvent.setup();
    const api = fakeApi({ ...PAGE, whatsapp: undefined });
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    await user.click(await screen.findByRole("button", { name: "Start" }));
    await screen.findByRole("heading", { name: "Confirm your email" });
    expect(screen.queryByTestId("bp-wa-continue")).toBeNull();
    expect(screen.queryByTestId("bp-wa-chat")).toBeNull();
  });

  it("a refused start shows the page's error, not a crash", async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.waStart.mockRejectedValue(new BotPageApiError("BOT_PAGE_THROTTLED", 429, 900));
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    await user.click(await screen.findByRole("button", { name: "Start" }));
    await user.click(await screen.findByTestId("bp-wa-continue"));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
