import React, { useCallback, useSyncExternalStore } from "react";

import { Link } from "react-router-dom";

import {
  type HubUpdate,
  useGetHubNeedsYouCountQuery,
  useGetHubNeedsYouQuery,
  useReadHubUpdatesMutation,
} from "@api/productHubNeedsYou";

import { shellCopy } from "../copy";
import { hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { prefKey, readPref, writePref } from "../shellPrefs";
import { useHubSignedIn } from "../useHubSignedIn";

/**
 * What moved while you were away (board F §1–2, 10 Dec). Home's right column is gone: what waits
 * on you is one line above the composer (`WaitingLine`), and what moved without you comes to you
 * as a toast while you're in the Hub and as a bell with a dot for what you missed
 * (`HubUpdatesBell.tsx`). This file holds the rules both read.
 */

/**
 * Updates that ask you to act are decisions or questions, never updates (board F §2): a leader to
 * choose, a question passed or sent back to you, a reminder about one, and the "is an Opportunity
 * … Choose its leader." update, which Needs you shows as the leader decision.
 */
const ASKS_YOU: HubUpdate["kind"][] = ["choose_leader", "passed_to_you", "sent_back", "reminder"];

export const asksYou = (u: HubUpdate): boolean =>
  ASKS_YOU.includes(u.kind) ||
  (u.kind === "opportunity" && /choose its leader\.?\s*$/i.test(u.text));

/** Where an update opens: its Opportunity, else its idea, else Needs you. */
export const updateTarget = (u: HubUpdate): string =>
  u.opportunityCode
    ? hubPath.opportunity(u.opportunityCode)
    : u.ideaId
      ? hubPath.idea(u.ideaId)
      : hubPath.needsYou();

/** The idea or Opportunity title ally-be quotes in an update's text (`… "Its title" …`). */
export const quotedTitle = (u: HubUpdate): string | null =>
  /"([^"]+)"|“([^”]+)”/.exec(u.text)?.slice(1).find(Boolean) ?? null;

/** Unread updates that only tell you something moved, newest first, minus those ✓'d here. */
export const missedUpdates = (
  updates: HubUpdate[] | undefined,
  readHere: ReadonlySet<string> = new Set(),
): HubUpdate[] =>
  (updates ?? [])
    .filter(u => u.unread && !asksYou(u) && !readHere.has(u.id))
    .sort((a, b) => (a.createdAt === b.createdAt ? 0 : a.createdAt < b.createdAt ? 1 : -1));

// ---------------------------------------------------------------------------------------------
// One update marked read here. ally-be marks all of a person's updates read at once
// (`POST needs-you/updates/read`) and has no route for one, so a single ✓ is kept in this browser,
// per person, until "Mark all read" (or Needs you) marks them read on the server.
// ---------------------------------------------------------------------------------------------

const READ_PREF = "updates-read";
const KEEP_READ = 200;
const listeners = new Set<() => void>();
let readCache: { key: string; raw: string[]; set: ReadonlySet<string> } | null = null;

const readHereFor = (key: string): ReadonlySet<string> => {
  const raw = readPref<string[]>(key, []);
  if (readCache && readCache.key === key && readCache.raw.join() === raw.join())
    return readCache.set;
  readCache = { key, raw, set: new Set(Array.isArray(raw) ? raw : []) };
  return readCache.set;
};

const setReadHere = (key: string, ids: string[]) => {
  writePref(key, ids.slice(-KEEP_READ));
  readCache = null;
  listeners.forEach(l => l());
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/**
 * The bell's list: updates you missed, read as the panel's Needs you reads them, with a slow
 * watch while the Hub is on screen so a new one can arrive as a toast. ✓ hides one here; Mark all
 * read marks every update read on the server.
 */
export const useMissedUpdates = () => {
  const { userId } = useHubSignedIn();
  const key = prefKey(READ_PREF, userId);
  const query = useGetHubNeedsYouQuery(undefined, hubWatch(true, 120_000));
  const readHere = useSyncExternalStore(
    subscribe,
    () => readHereFor(key),
    () => readHereFor(key),
  );
  const [readAll, { isLoading: marking }] = useReadHubUpdatesMutation();
  const missed = missedUpdates(query.data?.updates, readHere);
  const markOne = useCallback((id: string) => setReadHere(key, [...readHereFor(key), id]), [key]);
  const markAll = useCallback(async () => {
    try {
      await readAll().unwrap();
      setReadHere(key, []);
      return true;
    } catch {
      return false;
    }
  }, [readAll, key]);
  return { missed, updates: query.data?.updates, loaded: !!query.data, markOne, markAll, marking };
};

/**
 * Home's one line above the composer (board F §1): "N waiting on you · Answer now ›", opening
 * Needs you. Only when something waits, using the count the panel's badge shows; nothing at all
 * when nothing does.
 */
export const WaitingLine: React.FC = () => {
  const { data } = useGetHubNeedsYouCountQuery(undefined, hubWatch(true, 120_000));
  const n = data?.count ?? 0;
  if (n <= 0) return null;
  const c = shellCopy.waiting;
  return (
    <Link
      to={hubPath.needsYou()}
      data-testid="hub-waiting-line"
      className="flex items-center gap-2.5 border border-border-light border-l-[3px] border-l-destructive-500 bg-white px-3 py-2 text-sm text-typography-900 no-underline hover:bg-background-secondary"
    >
      <span
        aria-hidden
        className="rounded-[10px] bg-destructive-500 px-[7px] py-px text-xs font-semibold text-white"
      >
        {n}
      </span>
      <span className="min-w-0 flex-1">{c.line(n)}</span>
      <span className="text-primary-500">{c.answer}</span>
    </Link>
  );
};
