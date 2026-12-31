import React from "react";

import { RowButton } from "@ally-ui-mono/design-system";

import { fill, type BotPageCopy } from "../copy";

import type { OwnCardIcon, StartCard } from "../types";

/**
 * "an appointment" from "Appointments": the one thing a list holds, with its article. English
 * only; other languages use the list's name as the owner wrote it.
 */
export function oneOf(list: string, lang: string): string {
  if (lang !== "en") return list;
  const lower = list.trim().toLowerCase();
  const one = lower.endsWith("ies")
    ? `${lower.slice(0, -3)}y`
    : /(ss|ch|sh|x)es$/.test(lower)
      ? lower.slice(0, -2)
      : lower.endsWith("s") && !lower.endsWith("ss")
        ? lower.slice(0, -1)
        : lower;
  return `${/^[aeiou]/.test(one) ? "an" : "a"} ${one}`;
}

interface Worded {
  key: string;
  icon: Icon;
  /** A photo to show on the card instead of the icon. */
  image?: string | null;
  title: string;
  sub: string;
  /** The message a tap sends; none for "Talk to a person", which asks the team instead. */
  send?: string;
}

/** A card's words, in the page's language. */
export function wordCard(card: StartCard, copy: BotPageCopy): Worded {
  const start = copy.chat.start;
  if (card.kind === "own") {
    return {
      key: `own-${card.title}`,
      icon: card.icon,
      title: card.title,
      sub: card.sub,
      send: card.send,
    };
  }
  if (card.kind === "file") {
    return {
      key: `file-${card.media}-${card.title}`,
      icon: card.media,
      image: card.image,
      title: card.title,
      sub: start.one.sub,
      send: fill(start.one.send, { title: card.title }),
    };
  }
  if (card.kind === "media") {
    if (card.title) {
      return {
        key: `media-${card.media}`,
        icon: card.media,
        title: card.title,
        sub: start.one.sub,
        send: fill(start.one.send, { title: card.title }),
      };
    }
    const words = start[card.media];
    return { key: `media-${card.media}`, icon: card.media, ...words };
  }
  const words = start[card.kind];
  const values = { list: card.list.toLowerCase(), item: oneOf(card.list, copy.lang) };
  return {
    key: `${card.kind}-${card.list}`,
    icon: card.kind,
    // A list's own name keeps the owner's capitals.
    title:
      card.kind === "request" || card.kind === "browse" ? card.list : fill(words.title, values),
    // RX1 K30: a browse card says what its list is for, when Ally knows the list.
    sub: (card.kind === "browse" && card.key && start.browseSubs[card.key]) || words.sub,
    send: fill(words.send, values),
  };
}

type Icon =
  | "book"
  | "callback"
  | "request"
  | "browse"
  | "media"
  | "image"
  | "video"
  | "audio"
  | "document"
  | "person"
  | OwnCardIcon;

/** Simple line icons, in the brand colour. */
const PATHS: Record<Icon, string> = {
  book: "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9 14l2 2 4-4",
  callback:
    "M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z",
  request:
    "M9 5H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3M9 5a3 3 0 0 0 6 0M9 12h6M9 16h4",
  browse: "M4 6h16M4 12h16M4 18h10",
  media: "M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4",
  image: "M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4M15 9h.01",
  video: "M4 6h11v12H4zM15 10l5-3v10l-5-3",
  audio: "M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM19 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z",
  document: "M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6",
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  chat: "M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
  calendar:
    "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  phone:
    "M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z",
  location:
    "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  tag: "M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM8 8h.01",
};

/**
 * What a new chat offers to do, as cards above the questions: the assistant's lists and files,
 * and "Talk to a person" where the page offers one. A tap sends the card's message, which the
 * assistant answers with the same tools as a typed one.
 */
export const StartCards: React.FC<{
  cards: StartCard[];
  copy: BotPageCopy;
  business: string;
  busy: boolean;
  onSend(text: string): void;
  onAskPerson?(): void;
}> = ({ cards, copy, business, busy, onSend, onAskPerson }) => {
  const worded = cards.map(card => wordCard(card, copy));
  if (onAskPerson) {
    worded.push({
      key: "person",
      icon: "person",
      title: copy.chat.start.person.title,
      sub: fill(copy.chat.start.person.sub, { business }),
    });
  }
  if (!worded.length) return null;
  return (
    <section className="bp-start" aria-labelledby="bp-start-heading" data-testid="start-cards">
      <h2 id="bp-start-heading" className="bp-start__heading">
        {copy.chat.start.heading}
      </h2>
      <div className="bp-start__grid">
        {worded.map(card => (
          <div
            key={card.key}
            className={`bp-start__card${card.image ? " bp-start__card--photo" : ""}`}
          >
            <RowButton
              disabled={busy}
              onClick={() => (card.send ? onSend(card.send) : onAskPerson?.())}
            >
              <span className="bp-start__body">
                {card.image ? (
                  <img className="bp-start__photo" src={card.image} alt="" loading="lazy" />
                ) : (
                  <svg
                    className="bp-start__icon"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={PATHS[card.icon]} />
                  </svg>
                )}
                <span className="bp-start__text">
                  <span className="bp-start__title">{card.title}</span>
                  <span className="bp-start__sub">{card.sub}</span>
                </span>
              </span>
            </RowButton>
          </div>
        ))}
      </div>
    </section>
  );
};
