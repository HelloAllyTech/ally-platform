import type { HubFeedItem } from "@api/productHubNotes";

import { notesCopy as c } from "./notesCopy";

/** The feed's name filter in the address: `?from=<user id>`. */
export const NOTES_FROM_PARAM = "from";

export interface FeedDay {
  key: string;
  label: string;
  items: HubFeedItem[];
}

export const personIn = (name: string | null): string => name?.trim() || c.someone;

/** "Today", "Yesterday", "Friday 18 December"; the year only when it isn't this one. */
export const dayLabel = (at: Date, now = new Date()): string => {
  if (at.toDateString() === now.toDateString()) return c.today;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (at.toDateString() === yesterday.toDateString()) return c.yesterday;
  const day = at.toLocaleDateString("en-GB", { weekday: "long" });
  const date = at.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
  return `${day} ${date}`;
};

/**
 * The feed's rows (newest first already) grouped by the reader's own day. A row that arrives on two
 * pages, because someone posted between the two reads, is kept once.
 */
export const feedDays = (items: HubFeedItem[], now = new Date()): FeedDay[] => {
  const days: FeedDay[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const id = `${item.kind}-${item.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const at = new Date(item.at);
    const key = at.toDateString();
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(item);
    else days.push({ key, label: dayLabel(at, now), items: [item] });
  }
  return days;
};
