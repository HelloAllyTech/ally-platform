import { render, screen, within } from "@testing-library/react";

import { contrastRatio } from "../../utils/brandColour";
import { pickCopy } from "../copy";
import { FIXED, PRESETS, PRESET_IDS } from "../look/presets";
import { lookProps, resolveLook, textOnColour } from "../look/style";
import { Chat } from "../screens/Chat";
import { Cover } from "../screens/Cover";

import type { BotPageBranding, PublicBotPage } from "../types";

/** CP1: the chat page's presets and controls. */

const AA = 4.5;

describe("every preset reads at WCAG AA, light and dark", () => {
  it.each(PRESET_IDS.flatMap(id => (["light", "dark"] as const).map(mode => [id, mode] as const)))(
    "%s, %s",
    (id, mode) => {
      const c = PRESETS[id][mode];
      for (const text of [c.ink, c.muted]) {
        expect(contrastRatio(text, c.bg)).toBeGreaterThanOrEqual(AA);
        expect(contrastRatio(text, c.surface)).toBeGreaterThanOrEqual(AA);
      }
      expect(contrastRatio(c.tintInk, c.tint)).toBeGreaterThanOrEqual(AA);
      // The ink top bar draws the page background on ink.
      expect(contrastRatio(c.bg, c.ink)).toBeGreaterThanOrEqual(AA);
      // The preset's own colour carries readable text.
      expect(textOnColour(PRESETS[id].accent)).not.toBeNull();
    },
  );

  it.each(["light", "dark"] as const)("crisis information and the notice, %s", mode => {
    const f = FIXED[mode];
    expect(contrastRatio(f.cInk, f.cBg)).toBeGreaterThanOrEqual(AA);
    expect(contrastRatio(f.cTitle, f.cBg)).toBeGreaterThanOrEqual(AA);
    expect(contrastRatio(f.nInk, f.nBg)).toBeGreaterThanOrEqual(AA);
  });
});

const branding = (
  look: Partial<NonNullable<BotPageBranding["look"]>> | undefined,
): BotPageBranding => ({
  logoUrl: null,
  accentColour: "#2A6DB0",
  title: "Sunrise Mind",
  assistantName: "Asha",
  welcome: "Ask about our sessions, fees and timings.",
  ...(look ? { look: { accent: "#2A6DB0", logo: null, ...look } } : {}),
});

describe("the look resolver", () => {
  it("draws every page in the one Good Bots look, light, with its own colour", () => {
    expect(resolveLook(branding(undefined))).toMatchObject({
      preset: "warm",
      font: "classic",
      mode: "light",
      accent: "#2A6DB0",
      onAccent: "#FFFFFF",
    });
  });

  it("ignores a preset or font an older page stored: one design system for every bot", () => {
    const old = resolveLook(branding({ preset: "bold", font: "rounded" }));
    expect(old).toMatchObject({ preset: "warm", font: "classic", accent: "#2A6DB0" });
  });

  it("gives a colour that is only an old preset's default the Good Bots colour", () => {
    const r = resolveLook(branding({ accent: "#264D8E" }));
    expect(r.accent).toBe("#A5522F");
  });

  it("follows the device only when asked", () => {
    const calm = (theme: "light" | "dark" | "auto") => branding({ preset: "calm", theme });
    expect(resolveLook(calm("auto"), true).mode).toBe("dark");
    expect(resolveLook(calm("auto"), false).mode).toBe("light");
    expect(resolveLook(calm("light"), true).mode).toBe("light");
    expect(resolveLook(calm("dark"), false).mode).toBe("dark");
  });

  it("keeps a page with no preset light, whatever stale theme it sends (as ally-be does)", () => {
    expect(resolveLook(branding({ theme: "dark" }), true).mode).toBe("light");
  });

  it("puts dark text on a light brand colour", () => {
    const props = lookProps(branding({ accent: "#F5C518", preset: "warm" }));
    expect(props.style).toMatchObject({ "--brand-on-accent": "#111114" });
  });

  it("keeps crisis colours fixed whatever the preset, colour or font", () => {
    const a = lookProps(branding({ preset: "bold", accent: "#5B2BD1", font: "rounded" }));
    const b = lookProps(branding({ preset: "calm", accent: "#F5C518", font: "classic" }));
    for (const key of [
      "--bp-crisis-bg",
      "--bp-crisis-border",
      "--bp-crisis-ink",
      "--bp-crisis-font",
    ]) {
      expect((a.style as Record<string, string>)[key]).toBe(
        (b.style as Record<string, string>)[key],
      );
    }
  });
});

const page = (look?: Partial<NonNullable<BotPageBranding["look"]>>): PublicBotPage =>
  ({
    slug: "sunrise",
    access: "public",
    branding: branding(look ?? {}),
    suggestedQuestions: ["What are your fees?", "क्या आप हिंदी में बात करते हैं?"],
    prechat: [],
    maxMessageChars: 500,
    language: "en",
    turnstileSiteKey: null,
    crisis: { numbers: "Tele-MANAS 14416", compact: true },
    notice: "You are chatting with an AI assistant.",
  }) as PublicBotPage;

describe("the chat", () => {
  const copy = pickCopy("en");
  const noop = () => undefined;

  it("shows crisis information above the conversation, and the suggested questions", () => {
    render(
      <Chat
        page={page()}
        copy={copy}
        messages={[]}
        pending={null}
        onSend={noop}
        onNewChat={noop}
      />,
    );
    expect(screen.getByTestId("bp-crisis-info")).toBeInTheDocument();
    const chips = screen.getByRole("group", { name: copy.look.suggested });
    expect(within(chips).getAllByRole("button")).toHaveLength(2);
  });

  it("draws a crisis reply in the fixed style, with no picture", () => {
    const { container } = render(
      <Chat
        page={page({ avatar: { src: "/a.png", srcset: "", width: 256, height: 256, alt: "" } })}
        copy={copy}
        messages={[
          { id: "u", role: "user", text: "I don't want to be here", citations: [] },
          { id: "c", role: "assistant", text: "You're not alone.", citations: [], crisis: true },
          { id: "a", role: "assistant", text: "Sessions are ₹2,000.", citations: [] },
        ]}
        pending={null}
        onSend={noop}
        onNewChat={noop}
      />,
    );
    const crisis = screen.getByTestId("bp-crisis-reply");
    expect(crisis.closest(".bp-reply-row")).toBeNull();
    expect(crisis.querySelector("img")).toBeNull();
    // The normal reply has the picture beside it.
    const rows = container.querySelectorAll(".bp-reply-row");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[rows.length - 1].querySelector("img")).not.toBeNull();
  });

  it("shows the welcome sound with play, never autoplaying", async () => {
    render(
      <Chat
        page={page({
          welcomeMedia: {
            kind: "audio",
            title: "Welcome in Hindi",
            url: "https://signed/1",
            alt: null,
            caption: "नमस्ते!",
            durationSec: 18,
            width: null,
            height: null,
          },
        })}
        copy={copy}
        messages={[]}
        pending={null}
        onSend={noop}
        onNewChat={noop}
      />,
    );
    // Its player loads lazily (only pages with welcome media download it).
    expect(await screen.findByRole("button", { name: copy.look.playWelcome })).toBeInTheDocument();
    const audio = screen.getByTestId("bp-welcome-audio").querySelector("audio")!;
    expect(audio.getAttribute("preload")).toBe("none");
    expect(audio.autoplay).toBe(false);
  });
});

describe("the start screen", () => {
  it("shows the cover picture in place of the orb, and crisis information", () => {
    render(
      <Cover
        page={page({
          cover: {
            src: "/c.webp",
            srcset: "",
            width: 1600,
            height: 900,
            alt: "Sunrise Mind cover image",
          },
        })}
        copy={pickCopy("en")}
        onStart={() => undefined}
      />,
    );
    expect(screen.getByAltText("Sunrise Mind cover image")).toBeInTheDocument();
    expect(screen.getByTestId("bp-crisis-info")).toBeInTheDocument();
  });
});
