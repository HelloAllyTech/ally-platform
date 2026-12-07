import { useEffect, useRef, useState } from "react";

import { initials } from "../theme";

import type { BotPageCopy } from "../copy";
import type { BotPageBranding, WelcomeMedia } from "../types";

/**
 * CP1: the assistant's picture beside its replies, or its initials. Decorative: the reply's own
 * hidden "{name}:" prefix says who is speaking. Never on a crisis reply.
 */
export function AssistantAvatar({
  branding,
  size = 28,
}: {
  branding: BotPageBranding;
  size?: number;
}) {
  const avatar = branding.look?.avatar;
  return (
    <span className="bp-avatar" aria-hidden="true" style={{ width: size, height: size }}>
      {avatar ? (
        <img src={avatar.src} srcSet={avatar.srcset || undefined} sizes={`${size}px`} alt="" />
      ) : (
        initials(branding.assistantName || branding.title)
      )}
    </span>
  );
}

const PlayIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 4l13 8-13 8z" />
  </svg>
);
const PauseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
  </svg>
);

const minutes = (sec: number | null) =>
  sec == null ? "" : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/**
 * CP1: the welcome's picture (tap to enlarge) or sound (play and pause, never autoplay), from
 * "What it can send". Its caption and alt text always show. Lazy, so a slow connection loads it
 * last.
 */
export function WelcomeMediaView({ media, copy }: { media: WelcomeMedia; copy: BotPageCopy }) {
  if (media.kind === "image") return <WelcomeImage media={media} copy={copy} />;
  return <WelcomeAudio media={media} copy={copy} />;
}

function WelcomeImage({ media, copy }: { media: WelcomeMedia; copy: BotPageCopy }) {
  const [open, setOpen] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  const alt = media.alt || media.title;
  return (
    <figure className="bp-welcome-media" data-testid="bp-welcome-image">
      <button
        ref={opener}
        type="button"
        className="bp-welcome-media__open"
        aria-label={`${copy.look.enlarge}: ${alt}`}
        onClick={() => setOpen(true)}
      >
        <img
          src={media.url}
          alt={alt}
          loading="lazy"
          decoding="async"
          width={media.width ?? undefined}
          height={media.height ?? undefined}
        />
      </button>
      {media.caption && <figcaption>{media.caption}</figcaption>}
      {open && (
        <div className="bp-lightbox" role="dialog" aria-modal="true" aria-label={alt}>
          <img src={media.url} alt={alt} />
          <button
            ref={close}
            type="button"
            className="bp-pill"
            onClick={() => {
              setOpen(false);
              opener.current?.focus();
            }}
          >
            {copy.look.closeImage}
          </button>
        </div>
      )}
    </figure>
  );
}

function WelcomeAudio({ media, copy }: { media: WelcomeMedia; copy: BotPageCopy }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    setFailed(false);
    if (el.paused) el.play().catch(() => setFailed(true));
    else el.pause();
  };
  return (
    <div className="bp-welcome-audio" data-testid="bp-welcome-audio">
      <button
        type="button"
        className="bp-welcome-audio__play ally-press"
        aria-label={playing ? copy.look.pauseWelcome : copy.look.playWelcome}
        onClick={toggle}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <div className="bp-welcome-audio__text">
        <p>{media.caption || media.title}</p>
        {media.durationSec != null && <p className="bp-small">{minutes(media.durationSec)}</p>}
        {failed && (
          <p className="bp-error" role="alert">
            {copy.look.audioFailed}
          </p>
        )}
      </div>
      <audio
        ref={audio}
        src={media.url}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          setPlaying(false);
          setFailed(true);
        }}
      />
    </div>
  );
}
