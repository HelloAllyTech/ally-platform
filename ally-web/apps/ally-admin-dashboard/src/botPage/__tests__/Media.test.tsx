import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { botPageApi } from "../api";
import { BotPageApp } from "../BotPageApp";
import { MediaView, minutesSeconds } from "../components/media";
import { en } from "../copy/en";
import { hi } from "../copy/hi";
import { Chat } from "../screens/Chat";

import type { PublicBotPage, PublicFinal, PublicMedia } from "../types";

/** MM1: a photo, video, recording or PDF under the reply, on the page and in the bubble. */

type Api = typeof botPageApi;

const PAGE = {
  slug: "sukoon",
  access: "public",
  branding: {
    logoUrl: null,
    accentColour: "#0F766E",
    title: "Sukoon Clinic",
    assistantName: "Sukoon assistant",
  },
  suggestedQuestions: [],
  prechat: [],
  maxMessageChars: 500,
  language: "en",
  turnstileSiteKey: null,
} as unknown as PublicBotPage;

const base = {
  caption: null,
  alt: null,
  pageUrl: null,
  posterUrl: null,
  durationSec: null,
  width: null,
  height: null,
};

const MAP: PublicMedia = {
  ...base,
  id: "i1",
  kind: "image",
  title: "Clinic map",
  caption: "The entrance is on the lane behind Lakeview Pharmacy.",
  alt: "Map of Lake Road with the clinic marked",
  url: "https://cdn.example/map.jpg",
  pageUrl: "https://cdn.example/map-1600.webp",
  fileName: "map.jpg",
  size: "180 KB",
  width: 1600,
  height: 1200,
};

const VIDEO: PublicMedia = {
  ...base,
  id: "v1",
  kind: "video",
  title: "Your first visit",
  caption: "Two minutes on what to expect, and what to bring.",
  url: "https://cdn.example/visit.mp4",
  posterUrl: "https://cdn.example/visit.webp",
  fileName: "visit.mp4",
  size: "8 MB",
  durationSec: 125,
};

const AUDIO: PublicMedia = {
  ...base,
  id: "a1",
  kind: "audio",
  title: "Welcome",
  caption: "डॉ. मेहता की ओर से स्वागत",
  url: "https://cdn.example/welcome.m4a",
  fileName: "welcome.m4a",
  size: "400 KB",
  durationSec: 48,
};

const PDF: PublicMedia = {
  ...base,
  id: "d1",
  kind: "document",
  title: "Fees and timings",
  url: "https://cdn.example/fees.pdf",
  fileName: "Fees and timings.pdf",
  size: "240 KB",
};

describe("MediaView", () => {
  it("formats lengths as m:ss", () => {
    expect(minutesSeconds(48)).toBe("0:48");
    expect(minutesSeconds(125)).toBe("2:05");
    expect(minutesSeconds(59.6)).toBe("1:00");
  });

  it("shows a photo with its description and caption, loading lazily at its own size", () => {
    render(<MediaView media={MAP} copy={en} />);
    const img = screen.getByAltText(MAP.alt!);
    expect(img).toHaveAttribute("src", MAP.pageUrl);
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("width", "1600");
    expect(img).toHaveAttribute("height", "1200");
    expect(screen.getByText(MAP.caption!)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Open the photo larger: ${MAP.alt}` }),
    ).toBeInTheDocument();
  });

  it("falls back to the main file when there is no page size", () => {
    render(<MediaView media={{ ...MAP, pageUrl: null }} copy={en} />);
    expect(screen.getByAltText(MAP.alt!)).toHaveAttribute("src", MAP.url);
  });

  it("opens the photo larger, focuses Close, closes on Escape and gives focus back", async () => {
    const user = userEvent.setup();
    render(<MediaView media={MAP} copy={en} />);
    const opener = screen.getByRole("button", { name: /Open the photo larger/ });
    await user.click(opener);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByText(MAP.caption!)).toBeInTheDocument();
    const close = within(dialog).getByRole("button", { name: "Close" });
    expect(close).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("closes the larger photo with Close too", async () => {
    const user = userEvent.setup();
    render(<MediaView media={MAP} copy={en} />);
    await user.click(screen.getByRole("button", { name: /Open the photo larger/ }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows a video that never plays by itself or loads before it's asked for", () => {
    const { container } = render(<MediaView media={VIDEO} copy={en} />);
    const video = container.querySelector("video")!;
    expect(video).toHaveAttribute("src", VIDEO.url);
    expect(video).toHaveAttribute("poster", VIDEO.posterUrl);
    expect(video).toHaveAttribute("preload", "none");
    expect(video).toHaveAttribute("controls");
    expect(video).not.toHaveAttribute("autoplay");
    expect(video.autoplay).toBe(false);
    expect(screen.getByText("Your first visit · 2:05")).toBeInTheDocument();
    expect(screen.getByText(VIDEO.caption!, { exact: false })).toBeInTheDocument();
  });

  it("shows a recording with its caption and length", () => {
    const { container } = render(<MediaView media={AUDIO} copy={en} />);
    const audio = container.querySelector("audio")!;
    expect(audio).toHaveAttribute("src", AUDIO.url);
    expect(audio).toHaveAttribute("preload", "none");
    expect(audio).not.toHaveAttribute("autoplay");
    expect(screen.getByText(`${AUDIO.caption} · 0:48`)).toBeInTheDocument();
  });

  it("shows a PDF as a link card read aloud with its title, kind and size", () => {
    render(<MediaView media={PDF} copy={en} />);
    const link = screen.getByRole("link", { name: "Fees and timings, PDF, 240 KB. Open" });
    expect(link).toHaveAttribute("href", PDF.url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link).toHaveTextContent("PDF · 240 KB");
  });

  it("says a file is no longer here when it has no link", () => {
    render(<MediaView media={{ ...PDF, url: "" }} copy={en} />);
    expect(screen.getByText("This file is no longer available here.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("offers to try again when a file fails to load, and asks for it again", async () => {
    const user = userEvent.setup();
    const { container } = render(<MediaView media={VIDEO} copy={en} />);
    fireEvent.error(container.querySelector("video")!);
    const retry = screen.getByRole("button", { name: "Couldn't load this file. Try again" });
    await user.click(retry);
    expect(container.querySelector("video")).toHaveAttribute("src", VIDEO.url);
    expect(screen.queryByText("Couldn't load this file. Try again")).not.toBeInTheDocument();
  });

  it("uses the Hindi labels on a Hindi page", async () => {
    const user = userEvent.setup();
    render(
      <>
        <MediaView media={MAP} copy={hi} />
        <MediaView media={PDF} copy={hi} />
        <MediaView media={{ ...AUDIO, url: "" }} copy={hi} />
      </>,
    );
    expect(
      screen.getByRole("link", { name: "Fees and timings, PDF, 240 KB. खोलें" }),
    ).toBeInTheDocument();
    expect(screen.getByText("यह फ़ाइल अब यहाँ उपलब्ध नहीं है।")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: `फ़ोटो बड़ा करके देखें: ${MAP.alt}` }));
    expect(screen.getByRole("button", { name: "बंद करें" })).toHaveFocus();
  });
});

describe("media in the chat", () => {
  it("draws the file under the bubble, before the sources", async () => {
    const { container } = render(
      <Chat
        page={PAGE}
        copy={en}
        messages={[
          {
            id: "m1",
            role: "assistant",
            text: "Here's the full list.",
            citations: [{ title: "Fees and timings.pdf", url: null }],
            media: PDF,
          },
        ]}
        pending={null}
        onSend={() => undefined}
        onNewChat={() => undefined}
      />,
    );
    await screen.findByTestId("bp-media");
    const li = container.querySelector(".bp-msg")!;
    const kids = Array.from(li.children);
    // CP1: the reply bubble sits in a row with the assistant's picture.
    const bubble = kids.findIndex(
      k => k.classList.contains("bp-bubble") || !!k.querySelector(".bp-bubble"),
    );
    const media = kids.findIndex(k => k.getAttribute("data-testid") === "bp-media");
    const sources = kids.findIndex(k => k.querySelector(".bp-sources"));
    expect(bubble).toBeGreaterThanOrEqual(0);
    expect(media).toBe(bubble + 1);
    expect(sources).toBeGreaterThan(media);
  });

  function fakeApi(final: PublicFinal, history: unknown[] = []) {
    const api = {
      page: vi.fn().mockResolvedValue(PAGE),
      session: vi.fn().mockResolvedValue({ state: "ready", intakeDone: true, signedInAs: null }),
      conversation: vi.fn().mockResolvedValue({ conversationId: "c1", messages: history }),
      newConversation: vi.fn(),
      listen: vi.fn().mockResolvedValue(undefined),
      send: vi.fn(async (_s: string, _t: string, handlers: { onToken(t: string): void }) => {
        handlers.onToken(final.reply);
        return final;
      }),
    };
    return api as unknown as Api;
  }

  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
  });

  it("shows the file the reply's final event carries", async () => {
    const user = userEvent.setup();
    const api = fakeApi({
      reply: "We're at 14 Lake Road. I've sent a map below.",
      citations: [],
      messageId: "m1",
      conversationId: "c1",
      media: MAP,
    });
    render(<BotPageApp slug="sukoon" api={api} />);
    await user.click(await screen.findByRole("button", { name: "Start" }));
    await user.type(await screen.findByLabelText("Your message"), "Where are you?{Enter}");
    expect(await screen.findByAltText(MAP.alt!)).toBeInTheDocument();
    expect(screen.getByText(MAP.caption!)).toBeInTheDocument();
  });

  it("draws the file again from the conversation's history", async () => {
    const user = userEvent.setup();
    const api = fakeApi({ reply: "", citations: [], messageId: "x", conversationId: "c1" }, [
      {
        id: "q",
        role: "user",
        text: "What are your fees?",
        citations: [],
        createdAt: "2026-12-07T10:00:00Z",
      },
      {
        id: "a",
        role: "assistant",
        text: "Here's the full list.",
        citations: [],
        createdAt: "2026-12-07T10:00:01Z",
        media: PDF,
      },
    ]);
    render(<BotPageApp slug="sukoon" api={api} />);
    const start = await screen.findByRole("button", { name: "Start" }).catch(() => null);
    if (start) await user.click(start);
    expect(
      await screen.findByRole("link", { name: "Fees and timings, PDF, 240 KB. Open" }),
    ).toBeInTheDocument();
  });
});
