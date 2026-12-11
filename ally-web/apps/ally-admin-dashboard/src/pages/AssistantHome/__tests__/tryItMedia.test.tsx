import React from "react";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

/** MM1: Try it shows the file a reply sends, under the reply, as the page does. */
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

describe("Try it with media (MM1)", () => {
  it("shows the photo the reply sent, with its description and caption", async () => {
    const user = userEvent.setup();
    h.result = {
      reply: "We're at 14 Lake Road. I've sent a map below.",
      handledBy: "rag",
      citations: [],
      conversationId: "c1",
      latencyMs: 900,
      media: {
        id: "i1",
        kind: "image",
        title: "Clinic map",
        caption: "The entrance is on the lane behind Lakeview Pharmacy.",
        alt: "Map of Lake Road with the clinic marked",
        url: "https://cdn.example/map.jpg",
        pageUrl: "https://cdn.example/map.webp",
        posterUrl: null,
        fileName: "map.jpg",
        size: "180 KB",
        durationSec: null,
        width: 1600,
        height: 1200,
      },
    };
    render(<TryIt bot={BOT} page={VIEW} onClose={() => undefined} />);
    await user.type(screen.getByLabelText("Your message"), "Where are you?{Enter}");
    const img = await screen.findByAltText("Map of Lake Road with the clinic marked");
    expect(img).toHaveAttribute("src", "https://cdn.example/map.webp");
    expect(
      screen.getByText("The entrance is on the lane behind Lakeview Pharmacy."),
    ).toBeInTheDocument();
  });
});
