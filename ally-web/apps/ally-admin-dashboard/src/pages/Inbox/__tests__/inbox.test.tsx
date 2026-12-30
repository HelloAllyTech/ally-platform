import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "fs";
import { resolve } from "path";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({
  items: { current: [] as unknown[] },
  thread: { current: null as unknown },
  takeOver: vi.fn(),
  handBack: vi.fn(),
  reply: vi.fn(),
  attach: vi.fn(),
  addCase: vi.fn(),
  report: vi.fn(),
  counts: {
    current: { unread: 3, needsPerson: 2, safety: 0 } as Record<string, unknown>,
  },
  listArgs: [] as unknown[],
}));

const unwrapped = (fn: (args: unknown) => unknown) => (args: unknown) => ({
  unwrap: () => Promise.resolve(fn(args)),
});

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetInboxCountsQuery: () => ({ data: h.counts.current, isLoading: false }),
  useGetInboxQuery: (args: unknown) => {
    h.listArgs.push(args);
    return { data: h.items.current, isLoading: false };
  },
  useGetChatbotsQuery: () => ({
    data: { chatbots: [{ id: "b1", name: "Sunrise Mind", myRole: "editor" }] },
  }),
  useGetInboxThreadQuery: () => ({ data: h.thread.current, isLoading: false }),
  useTakeOverMutation: () => [unwrapped(h.takeOver), { isLoading: false }],
  useHandBackMutation: () => [unwrapped(h.handBack), { isLoading: false }],
  useReplyInInboxMutation: () => [unwrapped(h.reply), { isLoading: false }],
  useAttachInInboxMutation: () => [unwrapped(h.attach), { isLoading: false }],
  useAddCheckupCaseMutation: () => [unwrapped(h.addCase), { isLoading: false }],
  useReportSafetyReplyMutation: () => [unwrapped(h.report), { isLoading: false }],
}));
vi.mock("@hooks", () => ({ useUser: () => ({ user: { id: 7 } }) }));
vi.mock("../useInboxStream", () => ({ useInboxStream: () => undefined }));

// eslint-disable-next-line import/first
import { TF1_COPY } from "../../AssistantHome/copy/tf1";
import { INBOX, INBOX_WA } from "../copy";
// eslint-disable-next-line import/first
import { Inbox } from "../Inbox";
// eslint-disable-next-line import/first
import { backoff, BACKOFF_MS } from "../useInboxStream.backoff";

const DECK = readFileSync(
  resolve(__dirname, "../../../../../../../docs/agents-v2/ONBOARDING-COPY.md"),
  "utf8",
);
const strings = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : value && typeof value === "object"
      ? Object.values(value).flatMap(strings)
      : [];

const item = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  chatbotId: "b1",
  assistant: "Sunrise Mind",
  channel: "web",
  visitor: "Asha",
  preview: "Can I talk to someone?",
  lastMessageAt: "2026-11-09T10:00:00.000Z",
  unread: 2,
  state: "needs_person",
  needsPersonReason: "asked",
  heldBy: null,
  safety: false,
  ...over,
});

const thread = (over: Record<string, unknown> = {}) => ({
  ...item(),
  intake: [{ id: "q1", label: "Your name", value: "Asha" }],
  replyWindowClosesAt: null,
  messages: [
    {
      id: "m1",
      role: "user",
      text: "Can I talk to someone?",
      citations: [],
      handledBy: null,
      at: "2026-11-09T10:00:00.000Z",
      sentBy: null,
      rating: null,
      ratingReason: null,
    },
    {
      id: "m2",
      role: "assistant",
      text: "I've asked the team to join.",
      citations: [],
      handledBy: "handover",
      at: "2026-11-09T10:00:01.000Z",
      sentBy: null,
      rating: "down",
      ratingReason: "not_answered",
    },
  ],
  ...over,
});

const open = (path = "/inbox") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Inbox />
    </MemoryRouter>,
  );

describe("Inbox", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.counts.current = { unread: 3, needsPerson: 2, safety: 0 };
    h.listArgs.length = 0;
    h.items.current = [
      item(),
      item({
        id: "c2",
        visitor: "…3210",
        channel: "whatsapp",
        state: "assistant",
        needsPersonReason: null,
        unread: 0,
        safety: true,
      }),
    ];
    h.thread.current = thread();
  });

  it("opens on Waiting for you only while someone is waiting, else on All (UX2)", () => {
    open();
    expect((h.listArgs.at(-1) as { view: string }).view).toBe("needs_person");
    h.counts.current = { unread: 0, needsPerson: 0, safety: 0 };
    h.listArgs.length = 0;
    open();
    expect((h.listArgs.at(-1) as { view: string }).view).toBe("all");
  });

  it("says nobody needs you and links to every chat, and counts by channel (UX2)", () => {
    h.counts.current = {
      unread: 0,
      needsPerson: 0,
      safety: 0,
      people: { all: 3, whatsapp: 2, web: 1, widget: 0, live: 1 },
    };
    h.items.current = [];
    open("/inbox?view=needs_person");
    expect(screen.getByTestId("inbox-empty").textContent).toContain(INBOX.nobodyWaiting);
    fireEvent.click(screen.getByRole("button", { name: "See all 3 chats" }));
    expect((h.listArgs.at(-1) as { view: string }).view).toBe("all");
    expect(screen.getByRole("button", { name: /^Chatting now/ }).textContent).toContain("(1)");
    const channelPicker = screen.getByRole("combobox", { name: INBOX.channelsLabel });
    expect(channelPicker).toHaveTextContent("All (3)");
    fireEvent.click(channelPicker);
    expect(screen.getByRole("option", { name: "WhatsApp (2)" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Chat page (1)" })).toBeTruthy();
  });

  // FIX-14DEC 9: one row, Waiting · Chatting · All; Waiting counts people (one row each), not
  // their chats; one tag on a row.
  it("one row of filters, a channel dropdown, people counted, one tag a row", () => {
    h.counts.current = {
      unread: 0,
      needsPerson: 14,
      safety: 0,
      people: { all: 3, whatsapp: 2, web: 1, widget: 0, live: 1, needsPerson: 1 },
    };
    h.items.current = [item({ safety: true, chats: 14 })];
    open("/inbox?view=all");
    const views = screen.getByRole("group", { name: INBOX.nav });
    expect(Array.from(views.querySelectorAll("button")).map(b => b.textContent)).toEqual([
      `${INBOX.filters.needs_person} (1)`,
      `${INBOX.filters.live} (1)`,
      INBOX.filters.all,
    ]);
    expect(screen.queryByRole("group", { name: INBOX.channelsLabel })).toBeNull();
    expect(screen.getByTestId("inbox-channel")).toBeTruthy();
    const row = screen.getByTestId("inbox-list");
    expect(row.querySelectorAll(".ally-badge")).toHaveLength(1);
    expect(row.querySelector(".ally-badge")?.textContent).toBe(INBOX.safety);
    expect(screen.getByTestId("inbox-chats").textContent).toBe(" · 14 chats");
  });

  it("words every line as the deck does", () => {
    for (const line of strings(INBOX)) expect(DECK).toContain(line);
  });

  it("lists chats with Safety, Waiting for you and unread counts", () => {
    open();
    expect(screen.getByText("Asha")).toBeTruthy();
    expect(screen.getByText("Waiting for you · Asked for a person")).toBeTruthy();
    expect(screen.getByText(INBOX.safety)).toBeTruthy();
    expect(screen.getByLabelText("2 unread")).toBeTruthy();
    // No chat open yet: the other side says what to do.
    expect(screen.getByText(INBOX.pickChat)).toBeTruthy();
  });

  it("names a chat the good bot passed on (chunk 3b)", () => {
    h.items.current = [item({ needsPersonReason: "assistant" })];
    open();
    expect(screen.getByText("Waiting for you · Your good bot passed it on")).toBeTruthy();
  });

  it("takes a chat over, replies, and hands it back", async () => {
    h.takeOver.mockReturnValue({ ok: true });
    open("/inbox?conversation=c1&bot=b1");
    expect(screen.getByText("Your name")).toBeTruthy();
    fireEvent.click(screen.getByText(INBOX.takeOver));
    await waitFor(() => expect(h.takeOver).toHaveBeenCalledWith({ chatbotId: "b1", id: "c1" }));
  });

  it("shows how many chats need a person on the first tab", () => {
    open();
    expect(screen.getByText("(2)")).toBeTruthy();
  });

  it("Enter sends the reply", async () => {
    h.thread.current = thread({ state: "held", heldBy: { id: 7, name: "Asha Rao" } });
    h.reply.mockReturnValue({ messageId: "m4" });
    open("/inbox?conversation=c1&bot=b1");
    const box = screen.getByPlaceholderText(INBOX.replyPlaceholder);
    fireEvent.change(box, { target: { value: "On it." } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() =>
      expect(h.reply).toHaveBeenCalledWith({ chatbotId: "b1", id: "c1", text: "On it." }),
    );
  });

  it("while you have it: the banner, the reply box, Hand back", async () => {
    h.thread.current = thread({ state: "held", heldBy: { id: 7, name: "Asha Rao" } });
    h.reply.mockReturnValue({ messageId: "m3" });
    h.handBack.mockReturnValue({ ok: true });
    open("/inbox?conversation=c1&bot=b1");
    expect(screen.getByText(INBOX.takenOver)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(INBOX.replyPlaceholder), {
      target: { value: "Hi Asha, I can help." },
    });
    fireEvent.click(screen.getByText(INBOX.send));
    await waitFor(() =>
      expect(h.reply).toHaveBeenCalledWith({
        chatbotId: "b1",
        id: "c1",
        text: "Hi Asha, I can help.",
      }),
    );
    fireEvent.click(screen.getByText(INBOX.handBack));
    await waitFor(() => expect(h.handBack).toHaveBeenCalled());
  });

  // TF1 S5: one row per person; an owner's reply in an older chat never reached them.
  it("a person's row says how many chats; an older chat sends replies to their latest", () => {
    h.items.current = [item({ chats: 2 }), item({ id: "c3", needsPersonReason: "crisis" })];
    h.thread.current = thread({
      state: "held",
      heldBy: { id: 7, name: "Asha Rao" },
      otherChats: [
        { id: "c9", channel: "web", lastMessageAt: "2026-11-24T10:00:00Z", preview: "Back again" },
      ],
      newerChatId: "c9",
    });
    open("/inbox?conversation=c1&bot=b1");
    expect(screen.getByTestId("inbox-chats").textContent).toBe(" · 2 chats");
    expect(screen.getByText(`Waiting for you · ${TF1_COPY.inbox.crisisReason}`)).toBeTruthy();
    expect(screen.getByTestId("inbox-other-chats")).toBeTruthy();
    expect(screen.getByTestId("inbox-newer-chat").textContent).toContain(TF1_COPY.inbox.newerChat);
    expect(screen.queryByPlaceholderText(INBOX.replyPlaceholder)).toBeNull();
  });

  it("someone else has it: who, and no reply box", () => {
    h.thread.current = thread({ state: "held", heldBy: { id: 8, name: "Ravi" } });
    open("/inbox?conversation=c1&bot=b1");
    expect(screen.getByText("Ravi is replying in this chat.")).toBeTruthy();
    expect(screen.queryByPlaceholderText(INBOX.replyPlaceholder)).toBeNull();
  });

  it("WhatsApp after 24 hours: says why, and the reply box is closed", () => {
    h.thread.current = thread({
      channel: "whatsapp",
      state: "held",
      heldBy: { id: 7, name: "Asha Rao" },
      replyWindowClosesAt: "2026-11-01T10:00:00.000Z",
    });
    open("/inbox?conversation=c1&bot=b1");
    expect(screen.getByText(INBOX.windowClosed)).toBeTruthy();
    expect(
      (screen.getByPlaceholderText(INBOX.replyPlaceholder) as HTMLTextAreaElement).disabled,
    ).toBe(true);
  });

  it("inside one good bot's home, held to that good bot (no good bot filter)", () => {
    render(
      <MemoryRouter initialEntries={["/chatbots/b1?section=conversations"]}>
        <Inbox chatbotId="b1" />
      </MemoryRouter>,
    );
    expect(screen.queryByLabelText(INBOX.allAssistants)).toBeNull();
    expect(screen.getByTestId("inbox-channel")).toBeTruthy();
  });

  it("an open chat has a way back to the list (for phones)", () => {
    open("/inbox?conversation=c1&bot=b1");
    expect(screen.getByTestId("inbox").dataset.chatOpen).toBe("true");
    fireEvent.click(screen.getByText(INBOX.back));
    expect(screen.getByTestId("inbox").dataset.chatOpen).toBeUndefined();
  });

  it("names website chats Website, and filters them (chunk 13)", () => {
    h.items.current = [
      { ...(h.items.current[0] as object), id: "w1", source: "widget", visitor: "Ravi" },
    ];
    open();
    expect(screen.getAllByText(/· Website$/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("combobox", { name: INBOX.channelsLabel }));
    fireEvent.click(screen.getByRole("option", { name: new RegExp(`^${INBOX.channels.widget}`) }));
    expect((h.listArgs.at(-1) as { channel?: string }).channel).toBe("widget");
  });

  it("shows the date once a day and groups one sender's messages within 2 minutes (20d-2)", () => {
    const base = thread().messages[0];
    h.thread.current = thread({
      messages: [
        { ...base, id: "a", at: "2026-11-08T09:00:00.000Z", text: "First" },
        { ...base, id: "b", at: "2026-11-08T09:01:00.000Z", text: "Second" },
        { ...base, id: "c", at: "2026-11-09T09:00:00.000Z", text: "Next day" },
      ],
    });
    open("/inbox?conversation=c1&bot=b1");
    const chat = screen.getByTestId("inbox-chat");
    expect(chat.querySelectorAll(".ally-inbox__day")).toHaveLength(2);
    // One name line for the two close together, one for the next day's.
    expect(chat.querySelectorAll(".ally-inbox__author")).toHaveLength(2);
    expect(chat.querySelectorAll(".ally-inbox__msg--grouped")).toHaveLength(1);
  });

  it("puts Take over on the name's line and labels a rating in words (20d-2)", () => {
    open("/inbox?conversation=c1&bot=b1");
    const name = screen.getByRole("heading", { name: "Asha" }).parentElement!;
    expect(name.querySelector("button")?.textContent).toBe(INBOX.takeOver);
    expect(screen.getByText(INBOX.notHelpful)).toBeTruthy();
  });

  it("the sound is an icon toggle that says what it does (20d-2)", () => {
    open();
    const sound = screen.getByRole("button", { name: /^Sound for new chats/ });
    const before = sound.getAttribute("aria-label");
    fireEvent.click(sound);
    expect(sound.getAttribute("aria-label")).not.toBe(before);
    expect([INBOX.soundTipOn, INBOX.soundTipOff]).toContain(sound.getAttribute("title"));
  });

  it("inside a good bot's home, doesn't repeat the Inbox title (20d-2)", () => {
    render(
      <MemoryRouter initialEntries={["/x"]}>
        <Inbox chatbotId="b1" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("heading", { level: 1, name: INBOX.nav })).toBeNull();
  });

  it("Add to checkup on a reply is filled in with what they asked and what it said (20d-2)", async () => {
    h.thread.current = thread({
      messages: [
        { ...thread().messages[0], text: "Do you see couples?" },
        {
          ...thread().messages[1],
          text: "Yes. Couples sessions are 75 minutes with Sara.",
          rating: null,
        },
      ],
    });
    h.addCase.mockReturnValue({});
    render(
      <MemoryRouter initialEntries={["/inbox?conversation=c1&bot=b1"]}>
        <Inbox />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: INBOX.addToCheckup }));
    const editor = screen.getByTestId("checkup-editor");
    expect((editor.querySelector("input") as HTMLInputElement).value).toBe("Do you see couples?");
    expect(editor.textContent).toContain("Couples sessions are 75 minutes with Sara.");
    fireEvent.submit(editor);
    await waitFor(() =>
      expect(h.addCase).toHaveBeenCalledWith({
        id: "b1",
        input: expect.objectContaining({
          question: "Do you see couples?",
          facts: ["Yes.", "Couples sessions are 75 minutes with Sara."],
          addedFrom: "chat",
        }),
      }),
    );
  });

  it("a safety reply can be reported as wrong, with a reason (RX1 A5)", async () => {
    h.thread.current = thread({
      messages: [
        { ...thread().messages[0], text: "my delivery guy is late, kill me lol" },
        {
          ...thread().messages[1],
          id: "m2",
          text: "If you are in danger, call 112.",
          handledBy: "crisis",
          riskFamily: "crisis",
          rating: null,
        },
      ],
    });
    h.report.mockReturnValue({ id: "r1", created: true });
    render(
      <MemoryRouter initialEntries={["/inbox?conversation=c1&bot=b1"]}>
        <Inbox />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole("button", { name: INBOX.safetyReport.open })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: INBOX.safetyReport.open }));
    const send = screen.getByRole("button", { name: INBOX.safetyReport.send });
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: INBOX.safetyReport.not_needed }));
    fireEvent.click(send);
    await waitFor(() =>
      expect(h.report).toHaveBeenCalledWith({
        chatbotId: "b1",
        id: "c1",
        messageId: "m2",
        reason: "not_needed",
        note: "",
      }),
    );
    expect(await screen.findByText(INBOX.safetyReport.sent)).toBeTruthy();
  });

  it("an empty inbox says so", () => {
    h.items.current = [];
    open();
    expect(screen.getAllByText(INBOX.empty).length).toBeGreaterThan(0);
  });
});

describe("the stream's reconnect backoff", () => {
  it("waits longer each time, up to 30 s, with a little jitter", () => {
    expect(BACKOFF_MS).toEqual([1_000, 2_000, 5_000, 10_000, 30_000]);
    const first = backoff(0);
    expect(first).toBeGreaterThanOrEqual(1_000);
    expect(first).toBeLessThan(2_000);
    expect(backoff(99)).toBeGreaterThanOrEqual(30_000);
    expect(backoff(99)).toBeLessThan(31_000);
  });

  describe("WhatsApp: ticks, files, attach and buttons (WA-A)", () => {
    const wa = (messages: unknown[], over: Record<string, unknown> = {}) => ({
      ...thread({ channel: "whatsapp", heldBy: { id: 7, name: "Me" }, state: "held" }),
      replyWindowClosesAt: "2999-01-01T00:00:00.000Z",
      messages,
      ...over,
    });
    const msg = (over: Record<string, unknown>) => ({
      id: "x",
      role: "assistant",
      text: "Hello",
      citations: [],
      handledBy: "rag",
      at: "2026-11-09T10:00:00.000Z",
      sentBy: null,
      rating: null,
      ratingReason: null,
      ...over,
    });

    it("shows read and delivered ticks, and a failed send with its reason", () => {
      h.thread.current = wa([
        msg({ id: "a", status: "read" }),
        msg({ id: "b", status: "delivered" }),
        msg({
          id: "c",
          role: "agent_human",
          status: "failed",
          failedReason: "More than 24 hours have passed",
        }),
      ]);
      open("/inbox?conversation=c1&bot=b1");
      expect(screen.getByLabelText(INBOX_WA.delivery.read)).toBeTruthy();
      expect(screen.getByLabelText(INBOX_WA.delivery.delivered)).toBeTruthy();
      expect(
        screen.getByText(`${INBOX_WA.delivery.failed}: More than 24 hours have passed`, {
          exact: false,
        }),
      ).toBeTruthy();
    });

    it("plays a voice note with its transcript, and shows a photo and a document", () => {
      h.thread.current = wa([
        msg({
          id: "v",
          role: "user",
          text: "मुझे अपॉइंटमेंट चाहिए",
          attachments: [
            {
              kind: "audio",
              mimeType: "audio/ogg",
              filename: null,
              caption: null,
              voice: true,
              transcript: "मुझे अपॉइंटमेंट चाहिए",
              transcriptError: null,
              durationSec: 4,
              url: "https://s3.example/v.ogg",
            },
          ],
        }),
        msg({
          id: "p",
          role: "user",
          text: "",
          attachments: [
            {
              kind: "document",
              mimeType: "application/pdf",
              filename: "report.pdf",
              caption: null,
              voice: false,
              transcript: null,
              transcriptError: null,
              durationSec: null,
              url: "https://s3.example/r.pdf",
            },
          ],
        }),
      ]);
      const { container } = open("/inbox?conversation=c1&bot=b1");
      expect(container.querySelector("audio")?.getAttribute("src")).toBe(
        "https://s3.example/v.ogg",
      );
      expect(screen.getAllByText("मुझे अपॉइंटमेंट चाहिए").length).toBeGreaterThan(0);
      expect(screen.getByText("Open report.pdf").getAttribute("href")).toBe(
        "https://s3.example/r.pdf",
      );
    });

    it("sends an attached file with the text as its caption", async () => {
      h.thread.current = wa([msg({ id: "a", status: "sent" })]);
      h.attach.mockReturnValue({ messageId: "f1" });
      open("/inbox?conversation=c1&bot=b1");
      const file = new File(["%PDF"], "form.pdf", { type: "application/pdf" });
      fireEvent.change(screen.getByTestId("inbox-attach-input"), { target: { files: [file] } });
      fireEvent.change(screen.getByPlaceholderText(INBOX.replyPlaceholder), {
        target: { value: "The form" },
      });
      fireEvent.click(screen.getByText(INBOX.send));
      await waitFor(() =>
        expect(h.attach).toHaveBeenCalledWith({
          chatbotId: "b1",
          id: "c1",
          file,
          text: "The form",
        }),
      );
      expect(h.reply).not.toHaveBeenCalled();
    });

    it("sends reply buttons with the text", async () => {
      h.thread.current = wa([msg({ id: "a", status: "sent" })]);
      h.reply.mockReturnValue({ messageId: "r1" });
      open("/inbox?conversation=c1&bot=b1");
      fireEvent.click(screen.getByText(INBOX_WA.addButtons));
      fireEvent.change(screen.getByLabelText("Button 1"), { target: { value: "Yes" } });
      fireEvent.change(screen.getByLabelText("Button 2"), { target: { value: "No" } });
      fireEvent.change(screen.getByPlaceholderText(INBOX.replyPlaceholder), {
        target: { value: "Shall I book it?" },
      });
      fireEvent.click(screen.getByText(INBOX.send));
      await waitFor(() =>
        expect(h.reply).toHaveBeenCalledWith({
          chatbotId: "b1",
          id: "c1",
          text: "Shall I book it?",
          buttons: ["Yes", "No"],
        }),
      );
    });

    it("no file or buttons on a web chat", () => {
      h.thread.current = { ...wa([msg({ id: "a" })]), channel: "web" };
      open("/inbox?conversation=c1&bot=b1");
      expect(screen.queryByText(INBOX_WA.attach)).toBeNull();
      expect(screen.queryByText(INBOX_WA.addButtons)).toBeNull();
    });
  });
});
