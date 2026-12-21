import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { BotPageApiError, botPageApi as realApi, type botPageApi } from "../api";
import { BotPageApp } from "../BotPageApp";
import { parseSse } from "../../hooks/chatStream/sse";
import type { PublicBotPage, PublicSession } from "../types";

const PAGE: PublicBotPage = {
  slug: "sunrise-mind",
  access: "invite",
  branding: {
    logoUrl: null,
    accentColour: "#0F766E",
    title: "Sunrise Mind",
    subtitle: "Questions about our clinic",
    assistantName: "Sunny",
    avatarUrl: null,
    disclaimer: "Not a crisis service.",
    footerLink: { label: "Privacy", url: "https://sunrise.example/privacy" },
    welcome: "Ask us about appointments.",
  },
  suggestedQuestions: ["What are your fees?"],
  prechat: [
    { id: "name", label: "Your name", type: "text", required: true },
    {
      id: "reason",
      label: "Reason",
      type: "choice",
      required: true,
      options: ["Therapy", "Workshops"],
    },
  ],
  maxMessageChars: 200,
  language: "en",
  turnstileSiteKey: null,
};

const READY: PublicSession = { state: "ready", intakeDone: false, signedInAs: "a***@example.com" };

type Api = typeof botPageApi;

function fakeApi(over: Partial<Record<keyof Api, unknown>> = {}) {
  const api = {
    page: vi.fn().mockResolvedValue(PAGE),
    session: vi.fn(async (_slug: string, body?: { email?: string }) =>
      body?.email
        ? ({ state: "needs_code", intakeDone: false, signedInAs: null } as PublicSession)
        : ({ state: "needs_email", intakeDone: false, signedInAs: null } as PublicSession),
    ),
    verify: vi.fn().mockResolvedValue(READY),
    intake: vi.fn().mockResolvedValue({ intakeDone: true }),
    conversation: vi.fn().mockRejectedValue(new BotPageApiError("BOT_PAGE_START_AGAIN", 401)),
    newConversation: vi.fn().mockResolvedValue({ ok: true }),
    // The visitor stream (chunk 11a): ends at once unless a test feeds it.
    listen: vi.fn().mockResolvedValue(undefined),
    askForPerson: vi.fn().mockResolvedValue({
      reply: "I've asked the team to join. They usually reply within a few hours.",
      messageId: "m9",
      conversationId: "c1",
    }),
    send: vi.fn(
      async (
        _slug: string,
        _text: string,
        handlers: { onStatus(c: string): void; onToken(t: string): void },
      ) => {
        handlers.onStatus("searching");
        handlers.onToken("Sessions cost ");
        handlers.onToken("1500.");
        return {
          reply: "Sessions cost 1500.",
          citations: [{ title: "Fees", url: "https://sunrise.example/fees" }],
          messageId: "m2",
          conversationId: "c1",
        };
      },
    ),
    ...over,
  };
  return api as unknown as Api & Record<string, ReturnType<typeof vi.fn>>;
}

describe("BotPageApp", () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never; // reduced motion: instant reveal
  });

  it("goes cover → email → code → pre-chat questions one at a time → chat, then streams a reply", async () => {
    const user = userEvent.setup();
    const api = fakeApi();
    api.conversation
      .mockRejectedValueOnce(new BotPageApiError("BOT_PAGE_START_AGAIN", 401))
      .mockResolvedValue({ conversationId: null, messages: [] });
    render(<BotPageApp slug="sunrise-mind" api={api} />);

    expect(await screen.findByRole("heading", { name: "Sunrise Mind" })).toBeInTheDocument();
    // Stage 7: the welcome line shows; the retired subtitle, disclaimer and footer link never do.
    expect(screen.getByText("Ask us about appointments.")).toBeInTheDocument();
    expect(screen.queryByText("Not a crisis service.")).not.toBeInTheDocument();
    expect(screen.queryByText("Questions about our clinic")).not.toBeInTheDocument();
    expect(screen.queryByText("Privacy")).not.toBeInTheDocument();
    expect(screen.getByText("Only invited people can use this chat.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start" }));

    await screen.findByRole("heading", { name: "Confirm your email" });
    await user.type(screen.getByLabelText("Email address"), "asha@example.com");
    await user.click(screen.getByRole("button", { name: "Send code" }));
    expect(api.session).toHaveBeenLastCalledWith("sunrise-mind", { email: "asha@example.com" });

    await screen.findByRole("heading", { name: "Enter your code" });
    // Points someone without access to another address, without saying this one has none.
    expect(
      screen.getByText(/^No code\? .*Try the email address you were given access with\.$/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use a different email" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("6-digit code"), "123456");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(api.verify).toHaveBeenCalledWith("sunrise-mind", "asha@example.com", "123456");

    await screen.findByRole("heading", { name: "Your name" });
    expect(screen.getByText("Question 1 of 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please answer this question.");
    await user.type(screen.getByRole("textbox", { name: "Your name" }), "Asha");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("heading", { name: "Reason" });
    expect(screen.getByText("Question 2 of 2")).toBeInTheDocument();
    await user.click(screen.getByLabelText("Therapy"));
    await user.click(screen.getByRole("button", { name: "Start chatting" }));
    expect(api.intake).toHaveBeenCalledWith("sunrise-mind", [
      { id: "name", value: "Asha" },
      { id: "reason", value: "Therapy" },
    ]);

    await screen.findByText("Signed in as a***@example.com");
    await user.click(screen.getByRole("button", { name: "What are your fees?" }));
    // The stored reply replaces the revealed text, with its sources under it.
    expect(await screen.findByRole("link", { name: "Fees" })).toHaveAttribute(
      "href",
      "https://sunrise.example/fees",
    );
    expect(screen.getByText("Sessions cost 1500.")).toBeInTheDocument();
    expect(api.send.mock.calls[0][1]).toBe("What are your fees?");
  });

  it("resumes an open conversation on reload, skipping the cover", async () => {
    const api = fakeApi({
      conversation: vi.fn().mockResolvedValue({
        conversationId: "c1",
        messages: [
          { id: "m1", role: "user", text: "Hi", citations: [], createdAt: "" },
          {
            id: "m2",
            role: "assistant",
            text: "Hello! How can I help?",
            citations: [],
            createdAt: "",
          },
        ],
      }),
      session: vi.fn().mockResolvedValue({ ...READY, intakeDone: true }),
    });
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    expect(await screen.findByText("Hello! How can I help?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
  });

  it("New chat clears the thread", async () => {
    const user = userEvent.setup();
    const api = fakeApi({
      conversation: vi.fn().mockResolvedValue({
        conversationId: "c1",
        messages: [{ id: "m1", role: "user", text: "Hi", citations: [], createdAt: "" }],
      }),
      session: vi.fn().mockResolvedValue({ ...READY, intakeDone: true }),
    });
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    await screen.findByText("Hi");
    await user.click(screen.getByRole("button", { name: "New chat" }));
    expect(api.newConversation).toHaveBeenCalledWith("sunrise-mind");
    await waitFor(() => expect(screen.queryByText("Hi")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "What are your fees?" })).toBeInTheDocument();
  });

  it.each([
    [new BotPageApiError("BOT_PAGE_THROTTLED", 429, 300), "Please wait 5 min"],
    [new BotPageApiError("BOT_PAGE_BUSY_UNAVAILABLE", 503), "We're busy right now"],
  ])("explains a limit and puts the message back in the box", async (refusal, text) => {
    const user = userEvent.setup();
    const api = fakeApi({
      conversation: vi.fn().mockResolvedValue({
        conversationId: "c1",
        messages: [{ id: "m1", role: "user", text: "Hi", citations: [], createdAt: "" }],
      }),
      session: vi.fn().mockResolvedValue({ ...READY, intakeDone: true }),
      send: vi.fn().mockRejectedValue(refusal),
    });
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    await screen.findByText("Hi");
    await user.type(screen.getByLabelText("Your message"), "one more{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByLabelText("Your message")).toHaveValue("one more");
  });

  it("says a link is not available", async () => {
    const api = fakeApi({
      page: vi.fn().mockRejectedValue(new BotPageApiError("BOT_PAGE_NOT_FOUND", 404)),
    });
    render(<BotPageApp slug="gone" api={api} />);
    expect(await screen.findByRole("heading", { name: /isn't available/ })).toBeInTheDocument();
  });

  // FX20 T20-12: with the platform switch off the link said "isn't available" and nothing else.
  it("tells the bot's own team why a link is off, and the visitor only what they saw before", async () => {
    const gone = () => vi.fn().mockRejectedValue(new BotPageApiError("BOT_PAGE_NOT_FOUND", 404));
    const staff = fakeApi({
      page: gone(),
      staffOffReason: vi.fn().mockResolvedValue("platform_off"),
    });
    const { unmount } = render(<BotPageApp slug="kisan" api={staff} />);
    expect(await screen.findByTestId("bp-staff-note")).toHaveTextContent(
      "This bot's platform isn't switched on yet",
    );
    expect(screen.getByRole("heading", { name: /isn't available/ })).toBeInTheDocument();
    expect(staff.staffOffReason).toHaveBeenCalledWith("kisan");
    unmount();

    // A visitor (no dashboard sign-in: no reason) sees the same text as before, and nothing more.
    const visitor = fakeApi({ page: gone(), staffOffReason: vi.fn().mockResolvedValue(null) });
    render(<BotPageApp slug="kisan" api={visitor} />);
    expect(await screen.findByRole("heading", { name: /isn't available/ })).toBeInTheDocument();
    expect(screen.queryByTestId("bp-staff-note")).toBeNull();
  });

  it("asks for the reason only with the dashboard's sign-in, and sends the token only then", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    window.localStorage.removeItem("adminAccessToken");
    expect(await realApi.staffOffReason("kisan")).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    window.localStorage.setItem("adminAccessToken", "t0k");
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ reason: "platform_off" }), { status: 200 }),
    );
    expect(await realApi.staffOffReason("kisan")).toBe("platform_off");
    const [input, init] = fetchSpy.mock.calls[0];
    expect(String(input)).toContain("/api/v1/chatbots/page-off-reason/kisan");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer t0k");
    // Not on the bot (404) or any failure: nothing to say.
    fetchSpy.mockResolvedValueOnce(new Response("{}", { status: 404 }));
    expect(await realApi.staffOffReason("kisan")).toBeNull();
    window.localStorage.removeItem("adminAccessToken");
    fetchSpy.mockRestore();
  });

  // TF1 F11: a paused link said only "isn't available", with no crisis information.
  it("a paused assistant's link shows its off message, with the crisis lines", async () => {
    const api = fakeApi({
      page: vi.fn().mockRejectedValue(
        new BotPageApiError("BOT_PAGE_NOT_FOUND", 404, undefined, {
          assistantOff: "paused",
          offMessage:
            "Saathi is away right now.\nIf you're in danger, call 112. Tele-MANAS: 14416.",
        }),
      ),
    });
    render(<BotPageApp slug="paused" api={api} />);
    expect(
      await screen.findByRole("heading", { name: "Saathi is away right now." }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("bp-error-more")).toHaveTextContent("Tele-MANAS: 14416");
  });

  it("explains a wrong code and lets the visitor try again", async () => {
    const user = userEvent.setup();
    const api = fakeApi({
      verify: vi.fn().mockRejectedValue(new BotPageApiError("BOT_PAGE_CODE_WRONG", 400)),
    });
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    await user.click(await screen.findByRole("button", { name: "Start" }));
    await user.type(await screen.findByLabelText("Email address"), "asha@example.com");
    await user.click(screen.getByRole("button", { name: "Send code" }));
    await user.type(await screen.findByLabelText("6-digit code"), "000000");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That code isn't right.");
    expect(screen.getByRole("heading", { name: "Enter your code" })).toBeInTheDocument();
  });

  it("speaks Hindi when the page is set to Hindi", async () => {
    const api = fakeApi({ page: vi.fn().mockResolvedValue({ ...PAGE, language: "hi" }) });
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    expect(await screen.findByRole("button", { name: "शुरू करें" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("hi");
  });

  it("refuses a message over the page's limit before sending it", async () => {
    const user = userEvent.setup();
    const api = fakeApi({
      conversation: vi.fn().mockResolvedValue({
        conversationId: "c1",
        messages: [{ id: "m1", role: "user", text: "Hi", citations: [], createdAt: "" }],
      }),
      session: vi.fn().mockResolvedValue({ ...READY, intakeDone: true }),
    });
    render(<BotPageApp slug="sunrise-mind" api={api} />);
    await screen.findByText("Hi");
    await act(async () => {
      await user.click(screen.getByLabelText("Your message"));
      await user.paste("x".repeat(201));
    });
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(screen.getByText("201 of 200 characters")).toBeInTheDocument();
  });
});

describe("parseSse", () => {
  it("splits frames across chunks and skips pings", () => {
    const first = parseSse('event: status\ndata: {"code":"thinking"}\n\n: ping\n\nevent: tok');
    expect(first.events).toEqual([{ type: "status", data: { code: "thinking" } }]);
    const second = parseSse(`${first.rest}en\ndata: {"text":"Hi"}\n\n`);
    expect(second.events).toEqual([{ type: "token", data: { text: "Hi" } }]);
  });

  describe("Was this helpful? (chunk Q2a)", () => {
    const resumed = (rateable: boolean) =>
      fakeApi({
        conversation: vi.fn().mockResolvedValue({
          conversationId: "c1",
          messages: [
            { id: "m1", role: "user", text: "Fees?", citations: [], createdAt: "" },
            {
              id: "m2",
              role: "assistant",
              text: "Sessions cost 1500.",
              citations: [],
              createdAt: "",
              rateable,
            },
          ],
        }),
        session: vi.fn().mockResolvedValue({ ...READY, intakeDone: true }),
        feedback: vi.fn().mockResolvedValue({ rating: "down" }),
      });

    it("a thumbs down asks what was wrong, sends the reason and note, then thanks them", async () => {
      const user = userEvent.setup();
      const api = resumed(true);
      render(<BotPageApp slug="sunrise-mind" api={api} />);
      expect(await screen.findByText("Was this helpful?")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Not helpful" }));
      expect(api.feedback).toHaveBeenLastCalledWith("sunrise-mind", "m2", { rating: "down" });
      expect(screen.getByText("What was wrong?")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Wrong information" }));
      await user.type(screen.getByLabelText("Tell us more (optional)"), "It's 2000");
      const form = screen.getByRole("group", { name: "What was wrong?" });
      await user.click(within(form).getByRole("button", { name: "Send" }));
      expect(api.feedback).toHaveBeenLastCalledWith("sunrise-mind", "m2", {
        rating: "down",
        reason: "wrong_info",
        note: "It's 2000",
      });
      expect(screen.getByText("Thanks, this helps the team improve it.")).toBeInTheDocument();
    });

    it("a rating can be changed to a thumbs up", async () => {
      const user = userEvent.setup();
      const api = resumed(true);
      render(<BotPageApp slug="sunrise-mind" api={api} />);
      await user.click(await screen.findByRole("button", { name: "Not helpful" }));
      await user.click(screen.getByRole("button", { name: "Helpful" }));
      expect(api.feedback).toHaveBeenLastCalledWith("sunrise-mind", "m2", { rating: "up" });
      expect(screen.getByRole("button", { name: "Helpful" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.queryByText("What was wrong?")).not.toBeInTheDocument();
    });

    it("isn't shown under a reply that can't be rated, like a crisis reply", async () => {
      render(<BotPageApp slug="sunrise-mind" api={resumed(false)} />);
      expect(await screen.findByText("Sessions cost 1500.")).toBeInTheDocument();
      expect(screen.queryByText("Was this helpful?")).not.toBeInTheDocument();
    });
  });

  describe("a person stepping in (chunk 11a)", () => {
    const inChat = (over: Record<string, unknown> = {}) =>
      fakeApi({
        conversation: vi.fn().mockResolvedValue({
          conversationId: "c1",
          messages: [{ id: "m1", role: "user", text: "Hi", citations: [], createdAt: "" }],
        }),
        session: vi.fn().mockResolvedValue({ ...READY, intakeDone: true }),
        ...over,
      });

    it("a reply sent back to be rewritten never shows twice: the draft goes at once, the final takes its place", async () => {
      const user = userEvent.setup();
      let release: (() => void) | undefined;
      let handlers: { onStatus(c: string): void; onToken(t: string): void } | undefined;
      const api = inChat({
        send: vi.fn(
          (
            _slug: string,
            _text: string,
            h: { onStatus(c: string): void; onToken(t: string): void },
          ) =>
            new Promise(resolve => {
              handlers = h;
              h.onToken("Draft that the check sends back.");
              release = () =>
                resolve({
                  reply: "The checked reply.",
                  citations: [],
                  messageId: "m2",
                  conversationId: "c1",
                });
            }),
        ),
      });
      render(<BotPageApp slug="sunrise-mind" api={api} />);
      await screen.findByText("Hi");
      await user.type(screen.getByLabelText("Your message"), "When do you open?{Enter}");
      expect(await screen.findByText("Draft that the check sends back.")).toBeInTheDocument();
      act(() => handlers!.onStatus("rewriting"));
      // The draft leaves as the rewrite starts, with the status in its place: never frozen on screen.
      await waitFor(() =>
        expect(screen.queryByText("Draft that the check sends back.")).not.toBeInTheDocument(),
      );
      expect(screen.getByText("Improving the answer…")).toBeInTheDocument();
      act(() => handlers!.onToken("The checked reply."));
      await act(async () => release!());
      // It replaces the streamed bubble rather than rising in as a second message.
      expect(await screen.findByTestId("bp-reply-in-place")).toHaveTextContent(
        "The checked reply.",
      );
      expect(screen.getAllByText("The checked reply.")).toHaveLength(1);
    });

    it("Talk to a person asks the team and shows what the visitor is told", async () => {
      const user = userEvent.setup();
      const api = inChat();
      render(<BotPageApp slug="sunrise-mind" api={api} />);
      await user.click(await screen.findByRole("button", { name: "Talk to a person" }));
      expect(api.askForPerson).toHaveBeenCalledWith("sunrise-mind");
      expect(
        await screen.findByText(
          "I've asked the team to join. They usually reply within a few hours.",
        ),
      ).toBeInTheDocument();
    });

    it("a held message gets no reply bubble; the team's reply arrives live, with who joined", async () => {
      const user = userEvent.setup();
      let push: ((event: unknown) => void) | undefined;
      const api = inChat({
        send: vi.fn().mockResolvedValue({
          reply: "",
          citations: [],
          messageId: "m2",
          conversationId: "c1",
          held: true,
        }),
        listen: vi.fn(
          (_slug: string, onEvent: (event: unknown) => void, signal: AbortSignal) =>
            new Promise<void>(resolve => {
              push = onEvent;
              onEvent({ type: "hello", conversationId: "c1", by: "person" });
              signal.addEventListener("abort", () => resolve());
            }),
        ),
      });
      render(<BotPageApp slug="sunrise-mind" api={api} />);
      await screen.findByText("Hi");
      await user.type(screen.getByLabelText("Your message"), "Are you there?{Enter}");
      await waitFor(() => expect(api.send).toHaveBeenCalled());
      expect(screen.queryByText("Was this helpful?")).not.toBeInTheDocument();
      await waitFor(() => expect(push).toBeDefined());
      act(() =>
        push!({
          type: "message",
          id: "m3",
          role: "agent_human",
          text: "Hi, I'm here to help.",
          sender: "Asha from Sunrise Mind",
          createdAt: "",
        }),
      );
      expect(await screen.findByText("Hi, I'm here to help.")).toBeInTheDocument();
      // TF1 round 2 (Saathi): the server stores the one "has joined" notice; the page adds none.
      expect(
        screen.queryByText("Asha from Sunrise Mind has joined the chat."),
      ).not.toBeInTheDocument();
      act(() => push!({ type: "state", by: "assistant" }));
      expect(await screen.findByText("You're chatting with the bot again.")).toBeInTheDocument();
    });
  });

  describe("after a reload (TF1 round 2, Sahyog N-11 and N-14)", () => {
    const resumed = (messages: unknown[]) =>
      fakeApi({
        conversation: vi.fn().mockResolvedValue({ conversationId: "c1", messages }),
        session: vi.fn().mockResolvedValue({ ...READY, intakeDone: true }),
      });
    const HI = { id: "m1", role: "user", text: "Hi", citations: [], createdAt: "" };

    beforeEach(() => window.sessionStorage.clear());

    it("a reply's card is drawn again from the history", async () => {
      const api = resumed([
        HI,
        {
          id: "m2",
          role: "assistant",
          text: "Done: your application is sent (Ravi Test).",
          citations: [],
          createdAt: "",
          confirmation: {
            action: "create",
            list: "Applications",
            title: "Ravi Test",
            headline: "application",
            details: [{ label: "Service", value: "Aids and appliances" }],
          },
        },
      ]);
      render(<BotPageApp slug="sunrise-mind" api={api} />);
      expect(await screen.findByText("Aids and appliances")).toBeInTheDocument();
    });

    it("a message that didn't reach us stays as not sent, survives a reload, and sends again", async () => {
      const user = userEvent.setup();
      const send = vi.fn().mockRejectedValueOnce(new BotPageApiError("NETWORK")).mockResolvedValue({
        reply: "It's in review.",
        citations: [],
        messageId: "m3",
        conversationId: "c1",
      });
      const api = resumed([HI]);
      api.send = send as never;
      const first = render(<BotPageApp slug="sunrise-mind" api={api} />);
      await screen.findByText("Hi");
      await user.type(screen.getByLabelText("Your message"), "Status of my pension?{Enter}");
      expect(await screen.findByTestId("bp-unsent")).toHaveTextContent("Not sent");
      expect(screen.getByLabelText("Your message")).toHaveValue("Status of my pension?");
      first.unmount();

      // The reload: the server never got it, the page still has it.
      render(<BotPageApp slug="sunrise-mind" api={api} />);
      await screen.findByText("Hi");
      expect(screen.getByText("Status of my pension?")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Send again" }));
      expect(await screen.findByText("It's in review.")).toBeInTheDocument();
      expect(send).toHaveBeenLastCalledWith(
        "sunrise-mind",
        "Status of my pension?",
        expect.anything(),
        expect.anything(),
        undefined,
      );
      expect(screen.queryByTestId("bp-unsent")).not.toBeInTheDocument();
      expect(window.sessionStorage.getItem("ally-bp-unsent:sunrise-mind")).toBeNull();
    });
  });
});

describe("Sign out on the chat page (RX1 G2)", () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
  });

  it("signs out: clears the cookie, the screen and this tab's unsent messages, back to the start (RX1 G2)", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(
      "ally-bp-unsent:sunrise-mind",
      JSON.stringify([{ id: "u1", text: "my private question", createdAt: "" }]),
    );
    const api = fakeApi({
      session: vi.fn().mockResolvedValue({ ...READY, intakeDone: true }),
      conversation: vi.fn().mockResolvedValue({
        conversationId: "c1",
        messages: [
          { id: "m1", role: "user", text: "I feel low tonight", citations: [], createdAt: "" },
        ],
      }),
      signOut: vi.fn().mockResolvedValue({ ok: true }),
    });
    render(<BotPageApp slug="sunrise-mind" api={api} />);

    await screen.findByText("I feel low tonight");
    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(api.signOut).toHaveBeenCalledWith("sunrise-mind");
    expect(await screen.findByRole("button", { name: "Start" })).toBeInTheDocument();
    expect(screen.queryByText("I feel low tonight")).not.toBeInTheDocument();
    expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem("ally-bp-unsent:sunrise-mind")).toBeNull();
  });
});
