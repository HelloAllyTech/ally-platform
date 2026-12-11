import React from "react";

import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { en } from "@constants";

/** OX1 §5: the "Used" chips and "Improve this answer" under each Try it reply. */
const h = vi.hoisted(() => ({ result: null as unknown }));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAssistantHomeQuery: () => ({ data: { fields: {} } }),
  useGetBotImagesQuery: () => ({ data: [] }),
  useTestChatbotMutation: () => [() => ({ unwrap: () => Promise.resolve(h.result) })],
  useTestBotDraftMutation: () => [() => ({ unwrap: () => Promise.resolve(h.result) })],
  useGetChatbotWorkingCopyQuery: () => ({ data: undefined }),
}));
vi.mock("@hooks/useChatbotTestStream", () => {
  class ChatbotTestStreamUnavailable extends Error {}
  return {
    ChatbotTestStreamUnavailable,
    useChatbotTestStream: () => ({
      run: () => Promise.reject(new ChatbotTestStreamUnavailable()),
      cancel: () => undefined,
    }),
  };
});

// eslint-disable-next-line import/first
import { TryIt } from "../TryIt";

const BOT = { id: "b1", name: "Sukoon" } as never;
const VIEW = {
  slug: "sukoon",
  access: "public",
  settings: {
    branding: { logoUrl: null, accentColour: "#0F766E", title: "Sukoon", assistantName: "Sukoon" },
    brand: {},
    suggestedQuestions: [],
    limits: { maxMessageChars: 500 },
    language: "en",
  },
} as never;

const U = en.assistantCopilot.used;

const ask = async (result: Record<string, unknown>, onImprove = vi.fn()) => {
  const user = userEvent.setup();
  h.result = { citations: [], conversationId: "c1", latencyMs: 900, ...result };
  render(
    <MemoryRouter>
      <TryIt bot={BOT} page={VIEW} onClose={() => undefined} onImprove={onImprove} />
    </MemoryRouter>,
  );
  await user.type(screen.getByLabelText("Your message"), "When are you open?{Enter}");
  await screen.findByTestId("used-chips");
  return { user, onImprove };
};

describe("Try it: Used chips (OX1 §5)", () => {
  it("shows what the reply used, and Improve hands the reply to the copilot", async () => {
    const { user, onImprove } = await ask({
      reply: "We open at 9.",
      handledBy: "template",
      used: [{ kind: "exact_answer", id: "e1", question: "When are you open?" }],
    });
    const chips = screen.getByTestId("used-chips");
    expect(within(chips).getByText(U.label)).toBeInTheDocument();
    expect(within(chips).getByText(U.exactAnswer("When are you open?"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: U.improve }));
    expect(onImprove).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Improve this answer: "We open at 9."' }),
    );
  });

  it("shows the crisis chip, and no Improve on a crisis reply", async () => {
    await ask({ reply: "Please call 112.", handledBy: "crisis", used: [{ kind: "crisis" }] });
    expect(screen.getByText(U.crisis)).toBeInTheDocument();
    expect(screen.getByText(U.crisisTest)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: U.improve })).not.toBeInTheDocument();
  });
});
