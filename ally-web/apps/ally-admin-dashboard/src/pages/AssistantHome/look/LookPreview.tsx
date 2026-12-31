import React, { useMemo } from "react";

import { INK_BUBBLE, WHITE } from "./brandColours";
import { BotPagePreview } from "../../../botPage/BotPagePreview";
import { PRESETS } from "../../../botPage/look/presets";
import { textOnColour } from "../../../botPage/look/style";

import type { PublicBotPage, PublicImage, StartCard, WelcomeMedia } from "../../../botPage/types";
import type { PageLook } from "../../../types/botPage";

export type PreviewScreen = "start" | "chat" | "bubble";
export type PreviewDevice = "phone" | "desktop";

const image = (src: string | null | undefined, alt = ""): PublicImage | null =>
  src ? { src, srcset: "", width: 768, height: 768, alt } : null;

/**
 * CP1: the chat page as people will see it with this look, drawn by the real page screens
 * (`BotPagePreview`, which is inert and hidden from assistive technology: a picture of the page).
 * The bubble view puts the launcher and its open panel on a plain website.
 */
export const LookPreview: React.FC<{
  look: PageLook;
  name: string;
  assistantName: string;
  questions: string[];
  logoSrc: string | null;
  coverSrc: string | null;
  avatarSrc: string | null;
  welcomeMedia: WelcomeMedia | null;
  /** The start cards a new chat shows with this look. */
  startCards?: StartCard[];
  startPerson?: boolean;
  helpline: boolean;
  /** FX17 B5: the bot's support numbers from the server (`supportNumbers`); never made up here. */
  supportNumbers?: string | null;
  access: "public" | "organisation" | "invite";
  screen: PreviewScreen;
  device: PreviewDevice;
  label: string;
}> = props => {
  const { look, screen, device, label } = props;
  const page = useMemo<PublicBotPage>(() => {
    const accent = look.accent ?? PRESETS[look.preset].accent;
    return {
      slug: "preview",
      access: props.access,
      branding: {
        logoUrl: props.logoSrc,
        accentColour: accent,
        title: props.name,
        assistantName: props.assistantName || props.name,
        welcome: look.welcome,
        look: {
          accent,
          onAccent: textOnColour(accent) ?? WHITE,
          logo: image(props.logoSrc),
          preset: look.preset,
          font: look.font ?? PRESETS[look.preset].font,
          theme: look.theme,
          cover: image(props.coverSrc),
          avatar: image(props.avatarSrc),
          welcomeMedia: props.welcomeMedia,
        },
      },
      suggestedQuestions: props.questions.filter(q => q.trim()),
      startCards: props.startCards ?? [],
      startPerson: props.startPerson,
      prechat: [],
      maxMessageChars: 1000,
      language: "auto",
      turnstileSiteKey: null,
      crisis: { numbers: props.supportNumbers ?? null, compact: !props.helpline },
    };
  }, [look, props]);

  // The launcher wears the owner's bubble colour: passed to the stylesheet as custom properties.
  const bubble = look.bubbleColour === "ink" ? INK_BUBBLE : page.branding.accentColour;
  const launcherStyle = {
    "--launcher-bg": bubble,
    "--launcher-fg": textOnColour(bubble) ?? WHITE,
  } as React.CSSProperties;

  const drawn = (
    <BotPagePreview
      page={page}
      screen={screen === "start" ? "cover" : "chat"}
      sampleReply={look.welcome}
      empty
    />
  );

  const body =
    screen === "bubble" ? (
      <div className="cp1-site" aria-hidden="true">
        <div className="cp1-site__text">
          <span className="cp1-site__bar" />
          <span className="cp1-site__bar cp1-site__bar--short" />
        </div>
        <div className={`cp1-site__panel cp1-site__panel--${look.bubblePosition}`}>{drawn}</div>
        <span
          className={`ds-type-label cp1-site__launcher cp1-site__launcher--${look.bubblePosition}`}
          style={launcherStyle}
        >
          <span className="cp1-site__mark" />
          {look.bubbleLabel}
        </span>
      </div>
    ) : (
      drawn
    );

  return device === "desktop" ? (
    <figure className="cp1-browser" aria-label={label}>
      <div className="cp1-browser__bar" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className="cp1-browser__screen" data-testid="look-preview">
        {body}
      </div>
    </figure>
  ) : (
    <figure className="ally-phone" aria-label={label} style={{ margin: 0 }}>
      <div className="ally-phone__screen" data-testid="look-preview">
        {body}
      </div>
    </figure>
  );
};
