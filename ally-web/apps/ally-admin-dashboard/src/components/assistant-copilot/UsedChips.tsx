import React from "react";

import { Link } from "react-router-dom";

import { en } from "@constants";
import type { AssistantCopilotRequest, ReplyUsed } from "@types";

const U = en.assistantCopilot.used;

/** Where each chip's link goes on the assistant home (`?section=`, `?part=`). */
const HOME_LINK = {
  knows: "?section=knowledge&part=knows",
  lists: "?section=knowledge&part=lists",
  media: "?section=knowledge&part=media",
  safety: "?section=safety",
} as const;

const short = (text: string, max = 32): string =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/** "https://www.example.org/timings/" → "example.org/timings". */
export const shortAddress = (url: string): string => {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/+$/, "");
    return short(`${parsed.hostname.replace(/^www\./, "")}${path}`);
  } catch {
    return short(url);
  }
};

const readOn = (iso: string | null | undefined): string | null => {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

interface Chip {
  key: string;
  label: string;
  popover: string[];
  link?: { text: string; to?: string; href?: string };
}

/** One chip per thing the reply used (TEXTS-OX1 U1–U10). */
export const chipsFor = (used: ReplyUsed[] | undefined): Chip[] => {
  if (!used) return [{ key: "none", label: U.notRecorded, popover: [U.notRecordedPop] }];
  return used.map((item, i): Chip => {
    const key = `${item.kind}-${i}`;
    switch (item.kind) {
      case "exact_answer":
        return {
          key,
          label: U.exactAnswer(short(item.question)),
          popover: [U.exactAnswerPop],
          link: { text: U.openIt, to: HOME_LINK.knows },
        };
      case "page":
        return {
          key,
          label: U.page(shortAddress(item.url)),
          popover: [U.pagePop(readOn(item.readAt))],
          link: { text: U.openPage, href: item.url },
        };
      case "document":
        return {
          key,
          label: U.document(short(item.title)),
          popover: [U.documentPop],
          link: { text: U.openIt, to: HOME_LINK.knows },
        };
      case "list":
        return {
          key,
          label: U.list(item.name, item.wrote),
          popover: [U.listPop(item.name, item.wrote)],
          link: { text: U.openList, to: HOME_LINK.lists },
        };
      case "handover":
        return { key, label: U.handover, popover: [U.handoverPop(U.handoverWho)] };
      case "crisis":
        return {
          key,
          label: U.crisis,
          popover: [U.crisisPop, U.crisisTest],
          link: { text: U.seeSafety, to: HOME_LINK.safety },
        };
      case "rule":
        return {
          key,
          label: U.rule(item.name),
          popover: [U.rulePop],
          link: { text: U.seeSafety, to: HOME_LINK.safety },
        };
      case "media":
        return { key, label: U.media(short(item.title)), popover: [U.mediaPop(item.title)] };
      case "no_source":
        return {
          key,
          label: U.noSource,
          popover: [U.noSourcePop],
          link: { text: U.addAnswer, to: HOME_LINK.knows },
        };
    }
  });
};

let seq = 0;

/** X11: "Improve this answer" hands the reply to the copilot, word for word. */
export const improveRequestFor = (reply: string): AssistantCopilotRequest => {
  seq += 1;
  return {
    id: `improve:${Date.now()}:${seq}`,
    message: U.improveMessage(reply.trim()),
    context: { screen: "test" },
  };
};

/**
 * OX1 §5: the "Used" row under a test reply (staff only; the bot page never shows it). Each chip
 * opens a small popover saying what it used, with a link to open it. A native disclosure, so it
 * works by keyboard and is read out as expanded or collapsed.
 */
export const UsedChips: React.FC<{ used: ReplyUsed[] | undefined }> = ({ used }) => {
  const chips = chipsFor(used);
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-start gap-1 text-xs" data-testid="used-chips">
      <span className="py-0.5 font-medium text-typography-600">{U.label}</span>
      {chips.map(chip => (
        <details key={chip.key} className="relative" data-testid="used-chip">
          <summary className="cursor-pointer list-none rounded-full border border-border-strong-01 px-2 py-0.5">
            {chip.label}
          </summary>
          <div
            className="absolute left-0 z-10 mt-1 w-64 rounded border border-border-strong-01 bg-layer-01 p-2 shadow"
            role="note"
          >
            {chip.popover.map(line => (
              <p key={line}>{line}</p>
            ))}
            {chip.link?.href && (
              <a
                className="mt-1 inline-block underline"
                href={chip.link.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {chip.link.text}
              </a>
            )}
            {chip.link?.to && (
              <Link className="mt-1 inline-block underline" to={{ search: chip.link.to }}>
                {chip.link.text}
              </Link>
            )}
          </div>
        </details>
      ))}
    </div>
  );
};
