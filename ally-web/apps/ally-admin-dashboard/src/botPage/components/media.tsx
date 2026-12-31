import { useEffect, useRef, useState } from "react";

import { createPortal } from "react-dom";

import { Button, RowButton } from "@ally-ui-mono/design-system";

import { fill, type BotPageCopy } from "../copy";
import { MEDIA_COPY, type MediaCopy } from "./mediaCopy";

import type { PublicMedia } from "../types";

/** A length as `m:ss` (TEXTS-MM1 §4): 48 → "0:48", 125 → "2:05". */
export const minutesSeconds = (seconds: number): string => {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

const withLength = (text: string, seconds: number | null): string =>
  seconds ? (text ? `${text} · ${minutesSeconds(seconds)}` : minutesSeconds(seconds)) : text;

/**
 * MM1: the photo, video, recording or PDF the assistant sent with a reply, under its bubble (and in
 * Try it, which draws the same chat). Nothing plays by itself and nothing loads before it's asked
 * for, except a photo, which loads lazily. A file that fails to load offers to try again; a file
 * with no link says it's no longer here.
 */
export function MediaView({ media, copy }: { media: PublicMedia; copy: BotPageCopy }) {
  const t: MediaCopy = copy.lang === "hi" ? MEDIA_COPY.hi : MEDIA_COPY.en;
  const [failed, setFailed] = useState(false);
  // Bumped by "Try again": a new element asks for the file again.
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  const src = media.kind === "image" ? media.pageUrl || media.url : media.url;
  const onError = () => setFailed(true);

  if (!src) {
    return (
      <div className="bp-media bp-media--note" data-testid="bp-media" data-kind={media.kind}>
        <p className="bp-media__note">{t.gone}</p>
      </div>
    );
  }

  if (failed) {
    return (
      <div className="bp-media bp-media--note" data-testid="bp-media" data-kind={media.kind}>
        <span className="bp-media__retry">
          <Button
            variant="link"
            size="sm"
            wrap
            onClick={() => {
              setFailed(false);
              setAttempt(n => n + 1);
            }}
          >
            {t.failed}
          </Button>
        </span>
      </div>
    );
  }

  if (media.kind === "image") {
    const alt = media.alt ?? "";
    const ratio = media.width && media.height ? `${media.width} / ${media.height}` : undefined;
    return (
      <figure className="bp-media" data-testid="bp-media" data-kind="image">
        <div className="bp-media__img">
          <RowButton
            ref={opener}
            aria-label={alt ? `${t.enlarge}: ${alt}` : t.enlarge}
            onClick={() => setOpen(true)}
          >
            <img
              key={attempt}
              src={src}
              alt={alt}
              loading="lazy"
              width={media.width ?? undefined}
              height={media.height ?? undefined}
              style={ratio ? { aspectRatio: ratio } : undefined}
              onError={onError}
            />
          </RowButton>
        </div>
        {media.caption && <figcaption className="bp-media__cap">{media.caption}</figcaption>}
        {open && (
          <Lightbox
            src={src}
            alt={alt}
            caption={media.caption}
            closeLabel={t.close}
            label={alt || t.enlarge}
            onClose={() => {
              setOpen(false);
              opener.current?.focus();
            }}
          />
        )}
      </figure>
    );
  }

  if (media.kind === "video") {
    return (
      <figure className="bp-media" data-testid="bp-media" data-kind="video">
        <video
          key={attempt}
          controls
          preload="none"
          playsInline
          poster={media.posterUrl ?? undefined}
          src={src}
          aria-label={media.title}
          onError={onError}
        />
        <figcaption className="bp-media__cap">
          <span className="bp-media__title">{withLength(media.title, media.durationSec)}</span>
          {media.caption}
        </figcaption>
      </figure>
    );
  }

  if (media.kind === "audio") {
    return (
      <figure className="bp-media" data-testid="bp-media" data-kind="audio">
        <div className="bp-media__audio">
          <audio
            key={attempt}
            controls
            preload="none"
            src={src}
            aria-label={media.title}
            onError={onError}
          />
        </div>
        <figcaption className="bp-media__cap">
          {withLength(media.caption || media.title, media.durationSec)}
        </figcaption>
      </figure>
    );
  }

  const title = media.title || media.fileName;
  return (
    <div className="bp-media" data-testid="bp-media" data-kind="document">
      <a
        className="bp-doc"
        href={src}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={fill(t.pdfLabel, { title, size: media.size })}
      >
        <span className="bp-doc__icon" aria-hidden="true">
          {t.pdf}
        </span>
        <span className="bp-doc__text" aria-hidden="true">
          <span className="bp-doc__name">{title}</span>
          <span className="bp-doc__meta">
            {t.pdf} · {media.size}
          </span>
        </span>
        <span className="bp-doc__open" aria-hidden="true">
          {t.open}
        </span>
      </a>
      {media.caption && <p className="bp-media__cap">{media.caption}</p>}
    </div>
  );
}

/**
 * The photo larger, over everything (DESIGN §6): a modal dialog whose only control is Close, which
 * takes focus; Escape closes it too, and focus goes back to the photo. Drawn on `document.body`,
 * so a message's rise-in animation can't trap it inside the chat.
 */
function Lightbox({
  src,
  alt,
  caption,
  label,
  closeLabel,
  onClose,
}: {
  src: string;
  alt: string;
  caption: string | null;
  label: string;
  closeLabel: string;
  onClose(): void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === "Tab") {
        // Close is the only thing to reach: focus stays in the dialog.
        event.preventDefault();
        close.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return createPortal(
    <div
      className="bp-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-testid="bp-lightbox"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <span className="bp-lightbox__close">
        <Button
          ref={close}
          variant="ghost"
          iconOnly
          aria-label={closeLabel}
          onClick={onClose}
          icon={<span aria-hidden="true">×</span>}
        />
      </span>
      <img className="bp-lightbox__img" src={src} alt={alt} />
      {caption && <p className="bp-lightbox__cap">{caption}</p>}
    </div>,
    document.body,
  );
}
