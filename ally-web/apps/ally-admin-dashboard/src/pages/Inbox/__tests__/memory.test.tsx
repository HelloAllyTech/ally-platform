import React from "react";

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "fs";
import { resolve } from "path";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

/**
 * Memory (chunk 8a): what the assistant remembers beside a chat, Forget, Edit and Forget this
 * person for editors, the off state, the switch in How it works, and Try it's line.
 */
const h = vi.hoisted(() => ({
  memory: { current: null as unknown },
  failed: { current: false },
  forget: vi.fn(),
  edit: vi.fn(),
  forgetPerson: vi.fn(),
  save: vi.fn(),
}));
const unwrapped = (fn: (arg: unknown) => unknown) => (arg: unknown) => ({
  unwrap: () => Promise.resolve().then(() => fn(arg)),
});
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetPersonMemoryQuery: () => ({
    data: h.failed.current ? undefined : h.memory.current,
    isLoading: false,
    isError: h.failed.current,
    refetch: vi.fn(),
  }),
  useForgetMemoryLineMutation: () => [unwrapped(h.forget), { isLoading: false }],
  useEditMemoryLineMutation: () => [unwrapped(h.edit), { isLoading: false }],
  useForgetPersonMutation: () => [unwrapped(h.forgetPerson), { isLoading: false }],
  useSaveHomeFieldMutation: () => [unwrapped(h.save)],
}));
vi.mock("react-redux", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDispatch: () => vi.fn(),
}));

// eslint-disable-next-line import/first
import { HOME } from "../../AssistantHome/copy";
// eslint-disable-next-line import/first
import { MemorySettings } from "../../AssistantHome/sections/MemorySettings";
// eslint-disable-next-line import/first
import { testOnlyNotice } from "../../AssistantHome/TryIt";
// eslint-disable-next-line import/first
import { INBOX } from "../copy";
// eslint-disable-next-line import/first
import { MemoryPanel } from "../MemoryPanel";

const t = INBOX.memory;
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

const line = (over: Record<string, unknown> = {}) => ({
  id: "e1",
  section: "preferences",
  text: "prefers evenings",
  saidAt: "2026-11-12T10:00:00.000Z",
  expiresAt: "2027-05-11T10:00:00.000Z",
  sourceKind: "person",
  sourceMessageId: "m1",
  sourceConversationId: "c1",
  ...over,
});

const panel = (canEdit = true, onOpenSource = vi.fn()) => {
  render(
    <MemoryRouter>
      <MemoryPanel
        chatbotId="b1"
        contactId="p1"
        conversationId="c1"
        canEdit={canEdit}
        onOpenSource={onOpenSource}
      />
    </MemoryRouter>,
  );
  return onOpenSource;
};

beforeEach(() => {
  vi.clearAllMocks();
  h.failed.current = false;
  h.memory.current = {
    on: true,
    name: "Rahul",
    beforeChat: [{ label: "What are you looking for?", value: "Adult Therapy" }],
    summary: "They asked about fees and booked Thursday 19:00.",
    neverStore: ["Payment details", "Symptoms"],
    lines: [
      line(),
      line({
        id: "e2",
        section: "open_items",
        text: "waiting to hear about fees",
        expiresAt: null,
      }),
      line({
        id: "e3",
        section: "context",
        text: "comes with his mother",
        sourceKind: "owner",
        sourceConversationId: "c0",
      }),
    ],
  };
});

describe("What your good bot remembers", () => {
  it("shows each line by section, open items first, with its date and source", () => {
    const open = panel();
    expect(screen.getByRole("heading", { name: "What your good bot remembers about Rahul" }));
    const headings = screen.getAllByRole("heading", { level: 5 }).map(n => n.textContent);
    expect(headings).toEqual([
      "What they told the page before the chat",
      "Still open",
      "Preferences",
      "Context",
    ]);
    expect(
      screen.getAllByTestId("memory-line").map(n => n.querySelector("p")?.textContent),
    ).toEqual(["waiting to hear about fees", "prefers evenings", "comes with his mother"]);
    expect(screen.getByText(/Changed by your team/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Said on 12 Nov in this chat" })[0]);
    expect(open).toHaveBeenCalledWith("c1", "m1");
    expect(screen.getByRole("button", { name: "Said on 12 Nov in an earlier chat" })).toBeTruthy();
  });

  it("explains what it knows: name, the pre-chat, how long notes last, this chat, what it never keeps", () => {
    panel();
    expect(
      screen.getByText(
        "It uses these in later chats, so Rahul doesn't have to repeat themselves. You can change or forget any of it.",
      ),
    ).toBeTruthy();
    expect(screen.getByTestId("memory-before-chat").textContent).toContain("Adult Therapy");
    expect(screen.getAllByText(/Kept until 11 May/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Kept until forgotten/)).toBeTruthy();
    expect(screen.getByText(t.sectionHints.preferences)).toBeTruthy();
    expect(screen.getByTestId("memory-summary").textContent).toBe(
      "They asked about fees and booked Thursday 19:00.",
    );
    expect(screen.getByText("Payment details")).toBeTruthy();
    expect(screen.getByRole("link", { name: t.changeNever }).getAttribute("href")).toBe(
      "/assistants/b1?section=settings",
    );
  });

  it("forgets a line", async () => {
    panel();
    fireEvent.click(screen.getByRole("button", { name: "Forget “prefers evenings”" }));
    await waitFor(() => expect(h.forget).toHaveBeenCalledWith({ chatbotId: "b1", id: "e1" }));
    expect(await screen.findByText(t.forgotten)).toBeTruthy();
  });

  it("edits a line, and shows why an edit was refused", async () => {
    panel();
    const row = screen.getAllByTestId("memory-line")[1];
    fireEvent.click(within(row).getByRole("button", { name: t.edit }));
    fireEvent.change(within(row).getByRole("textbox", { name: t.edit }), {
      target: { value: "prefers late evenings" },
    });
    fireEvent.click(within(row).getByRole("button", { name: t.save }));
    await waitFor(() =>
      expect(h.edit).toHaveBeenCalledWith({
        chatbotId: "b1",
        id: "e1",
        text: "prefers late evenings",
      }),
    );

    h.edit.mockImplementation(() => {
      throw { data: { code: "never_store" } };
    });
    fireEvent.click(within(row).getByRole("button", { name: t.edit }));
    fireEvent.change(within(row).getByRole("textbox", { name: t.edit }), {
      target: { value: "PIN 1234" },
    });
    fireEvent.click(within(row).getByRole("button", { name: t.save }));
    expect(await within(row).findByRole("alert")).toHaveProperty("textContent", t.neverStore);
  });

  it("forgets the person after one confirmation; Keep does nothing", async () => {
    panel();
    fireEvent.click(screen.getByRole("button", { name: t.forgetPerson }));
    expect(screen.getByRole("heading", { name: "Forget everything about Rahul?" })).toBeTruthy();
    expect(screen.getByText(t.confirmBody)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.keep }));
    expect(h.forgetPerson).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: t.forgetPerson }));
    fireEvent.click(screen.getByRole("button", { name: t.confirm }));
    await waitFor(() =>
      expect(h.forgetPerson).toHaveBeenCalledWith({ chatbotId: "b1", contactId: "p1" }),
    );
    expect(await screen.findByText(t.forgotPerson)).toBeTruthy();
  });

  it("viewers read, and can't forget or edit", () => {
    panel(false);
    expect(screen.getAllByTestId("memory-line")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: t.edit })).toBeNull();
    expect(screen.queryByRole("button", { name: /Forget/ })).toBeNull();
  });

  it("with memory off says so, with the way to the switch", () => {
    h.memory.current = {
      on: false,
      name: null,
      beforeChat: [],
      summary: null,
      neverStore: [],
      lines: [],
    };
    panel();
    expect(screen.getByTestId("memory-off").textContent).toContain(t.off);
    expect(screen.getByRole("link", { name: t.turnOn }).getAttribute("href")).toBe(
      "/assistants/b1?section=settings",
    );
    expect(screen.getByRole("heading", { name: t.titleNoName })).toBeTruthy();
  });

  it("with memory off, a person with a name can still be forgotten (FX20 J)", async () => {
    h.memory.current = {
      on: false,
      name: "Ramesh Patil",
      beforeChat: [],
      summary: null,
      neverStore: [],
      lines: [],
    };
    panel();
    fireEvent.click(screen.getByRole("button", { name: t.forgetPerson }));
    fireEvent.click(screen.getByRole("button", { name: t.confirm }));
    await waitFor(() =>
      expect(h.forgetPerson).toHaveBeenCalledWith({ chatbotId: "b1", contactId: "p1" }),
    );
  });

  it("with memory on and nothing yet, says notes appear as they chat", () => {
    h.memory.current = {
      on: true,
      name: null,
      beforeChat: [],
      summary: null,
      neverStore: ["Payment details"],
      lines: [],
    };
    panel();
    expect(screen.getByText(t.empty)).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.forgetPerson })).toBeNull();
  });

  it("a failed load offers to try again", () => {
    h.failed.current = true;
    panel();
    expect(screen.getByRole("alert").textContent).toContain(t.loadFailed);
  });
});

describe("Remember people between chats, in How it works", () => {
  const home = (memory: unknown, canEdit = true) =>
    ({
      canEdit,
      fields: { memory: { value: memory, version: "000000000000000a" } },
    }) as never;

  it("turns memory on, and shows the defaults that can't be removed", async () => {
    render(
      <MemorySettings
        botId="b1"
        home={home({ on: false, neverStore: [], defaults: ["Payment details", "Symptoms"] })}
        canEdit
      />,
    );
    expect(screen.getByText("Payment details")).toBeTruthy();
    expect(screen.getByText("Symptoms")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Payment details/ })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: /Remember people between chats/ }));
    });
    await waitFor(() =>
      expect(h.save).toHaveBeenCalledWith(
        expect.objectContaining({
          field: "memory",
          value: { on: true, neverStore: [], defaults: ["Payment details", "Symptoms"] },
        }),
      ),
    );
  });

  it("is read-only for a viewer", () => {
    render(
      <MemorySettings
        botId="b1"
        home={home({ on: true, neverStore: ["Religion"], defaults: [] }, false)}
        canEdit={false}
      />,
    );
    expect(
      (screen.getByRole("switch", { name: /Remember people between chats/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.queryByRole("button", { name: HOME.memory.add })).toBeNull();
  });

  it("shows nothing when ally-be doesn't send the field", () => {
    const { container } = render(
      <MemorySettings botId="b1" home={{ canEdit: true, fields: {} } as never} canEdit />,
    );
    expect(container.innerHTML).toBe("");
  });
});

describe("Try it", () => {
  it("says what it would remember, and that it wasn't saved", () => {
    expect(testOnlyNotice({ wouldRemember: ["prefers evenings"] }).map(n => n.text)).toEqual([
      "Would remember: prefers evenings",
      HOME.userLists.tryIt.testOnly,
    ]);
    expect(testOnlyNotice({})).toEqual([]);
  });
});

describe("the copy", () => {
  it.each([...strings(INBOX.memory), ...strings(HOME.memory)])("is the deck's: %s", line =>
    expect(DECK).toContain(line),
  );
});

describe("MESH5: the summariser's note at chat end", () => {
  it("shows the note, why it was written, and that only the team sees it", () => {
    h.memory.current = {
      ...(h.memory.current as object),
      chatEndNote: {
        summary: "Asked about fees; booked a call back.",
        asks: ["Fees for adult therapy"],
        openItems: ["Confirm Thursday's time"],
        reason: "handover",
        at: "2026-12-18T10:00:00Z",
      },
    };
    panel();
    const note = screen.getByTestId("memory-chat-end");
    expect(within(note).getByText("Note at chat end")).toBeTruthy();
    expect(note.textContent).toContain("Written when the chat was handed to a person.");
    expect(note.textContent).toContain("Only your team sees this note.");
    expect(within(note).getByText("Fees for adult therapy")).toBeTruthy();
    expect(within(note).getByText("Confirm Thursday's time")).toBeTruthy();
  });

  it("shows nothing without a note", () => {
    panel();
    expect(screen.queryByTestId("memory-chat-end")).toBeNull();
  });
});
