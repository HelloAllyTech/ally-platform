import React, { useMemo } from "react";

import { BotPagePreview } from "../../botPage/BotPagePreview";
import { readableAccent } from "../../utils/colourPicks";

import type { PublicBotPage } from "../../botPage/types";
import type { BotPageBrand } from "../../types/botPage";

const DEFAULT_ACCENT = "#3B3BD9";

/**
 * The bot page as visitors will see it, from settings not yet published (chunk 20d): the draft's
 * words and the brand being edited, drawn by the real bot page screens (`BotPagePreview`). Used
 * inside the phone frame on "Make it yours" and Look and feel.
 */
export const BrandPreview: React.FC<{
  name: string;
  brand: BotPageBrand;
  logoSrc: string | null;
  coverSrc: string | null;
  screen: "cover" | "chat";
  introduction?: string;
  suggestedQuestions?: string[];
  disclaimer?: string;
  statusLine?: string;
  /** TF1: the page's real access, so the preview's cover line matches the page. */
  access?: "public" | "organisation" | "invite";
}> = ({
  name,
  brand,
  logoSrc,
  coverSrc,
  screen,
  introduction = "",
  suggestedQuestions = [],
  disclaimer = "",
  statusLine,
  access = "invite",
}) => {
  const page = useMemo<PublicBotPage>(() => {
    const accent = readableAccent(brand.accent ?? DEFAULT_ACCENT);
    return {
      slug: "preview",
      access,
      branding: {
        logoUrl: logoSrc,
        accentColour: accent,
        title: name,
        subtitle: introduction,
        // Stage 7: the page shows the welcome line where the subtitle was.
        welcome: introduction,
        assistantName: name,
        avatarUrl: null,
        disclaimer,
        footerLink: null,
        look: {
          // CP1: a page's stored theme and cover count only once it has a CP1 look (a preset);
          // values stored before stage 7 stay inert, as ally-be treats them.
          theme: brand.preset ? brand.theme : "light",
          ...(brand.preset ? { preset: brand.preset } : {}),
          accent,
          logo: logoSrc ? { src: logoSrc, srcset: "", width: 256, height: 256, alt: "" } : null,
          cover:
            coverSrc && brand.preset
              ? { src: coverSrc, srcset: "", width: 768, height: 432, alt: "" }
              : null,
        },
      },
      suggestedQuestions,
      prechat: [],
      maxMessageChars: 1000,
      language: "en",
      turnstileSiteKey: null,
    };
  }, [brand, coverSrc, disclaimer, introduction, logoSrc, name, suggestedQuestions]);
  return (
    <BotPagePreview
      page={page}
      screen={screen}
      sampleReply={introduction}
      statusLine={statusLine}
    />
  );
};
