import React from "react";

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ApiEndpoints } from "@constants";

/**
 * TE1 findings (Guided sessions, round 2): the top-bar Try it ran the assistant's own test, so a
 * session bot not yet live answered with its generic purpose. It now runs Edit's Test column path.
 */
const h = vi.hoisted(() => ({
  wc: undefined as unknown,
  bot: vi.fn(),
  draft: vi.fn(),
  paths: [] as string[],
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAssistantHomeQuery: () => ({ data: { fields: {} } }),
  useGetBotImagesQuery: () => ({ data: [] }),
  useGetChatbotWorkingCopyQuery: () => ({ data: h.wc }),
  useTestChatbotMutation: () => [
    (request: unknown) => ({
      unwrap: () => {
        h.bot(request);
        return Promise.resolve({ reply: "From the bot.", citations: [], conversationId: "c1" });
      },
    }),
  ],
  useTestBotDraftMutation: () => [
    (request: unknown) => ({
      unwrap: () => {
        h.draft(request);
        return Promise.resolve({ reply: "From the draft.", citations: [], conversationId: "c2" });
      },
    }),
  ],
}));
vi.mock("@hooks/useChatbotTestStream", () => {
  class ChatbotTestStreamUnavailable extends Error {}
  return {
    ChatbotTestStreamUnavailable,
    useChatbotTestStream: (pathFor: (id: string) => string) => {
      h.paths.push(pathFor("x"));
      return {
        run: () => Promise.reject(new ChatbotTestStreamUnavailable()),
        cancel: () => undefined,
      };
    },
  };
});

// eslint-disable-next-line import/first
import { TryIt, sessionDraftOf } from "../TryIt";

const BOT = { id: "b1", name: "Umeed" } as never;
const VIEW = {
  slug: "umeed",
  access: "public",
  settings: {
    branding: { logoUrl: null, accentColour: "#0F766E", title: "Umeed", assistantName: "Umeed" },
    brand: {},
    suggestedQuestions: [],
    limits: { maxMessageChars: 500 },
    language: "en",
  },
} as never;

const wc = (purpose: string | null, live = false) =>
  ({ draftId: "d1", live, fields: { purpose: { value: purpose, version: "v" } } }) as never;

describe("sessionDraftOf", () => {
  it.each([
    ["a session bot not yet live", wc("session"), "d1"],
    ["a live session bot (its own test runs the session)", wc("session", true), null],
    ["a bot with another purpose", wc("answer"), null],
    ["no working copy", undefined, null],
  ])("%s → %s", (_, view, expected) => {
    expect(sessionDraftOf(view)).toBe(expected);
  });
});

describe("Try it on a session bot", () => {
  const send = async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <TryIt bot={BOT} page={VIEW} onClose={() => undefined} />
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText("Your message"), "hi{Enter}");
  };

  it("runs the draft's test, like Edit's Test column", async () => {
    h.wc = wc("session");
    h.paths = [];
    await send();
    expect(await screen.findByText("From the draft.")).toBeInTheDocument();
    expect(h.draft).toHaveBeenCalledWith(expect.objectContaining({ id: "d1", message: "hi" }));
    expect(h.paths.at(-1)).toBe(ApiEndpoints.BOT_DRAFTS.TEST_STREAM("x"));
  });

  it("keeps the assistant's own test for any other bot", async () => {
    h.wc = wc("answer");
    h.paths = [];
    await send();
    expect(await screen.findByText("From the bot.")).toBeInTheDocument();
    expect(h.bot).toHaveBeenCalledWith(expect.objectContaining({ id: "b1" }));
    expect(h.paths.at(-1)).toBe(ApiEndpoints.CHATBOTS.TEST_STREAM("x"));
  });
});
