import { createContext, useCallback, useEffect, useState } from "react";

import { useGetBookChaptersQuery } from "@api";

/** The HTTP status of an RTK Query error, if it has one. */
export const errorStatus = (error: unknown): number | undefined => {
  const status = (error as { status?: unknown } | undefined)?.status;
  return typeof status === "number" ? status : undefined;
};

/** What the server said went wrong, if it said ("message" is a string or a list of strings). */
export const errorMessage = (error: unknown): string | undefined => {
  const message = (error as { data?: { message?: unknown } } | undefined)?.data?.message;
  if (typeof message === "string" && message.trim()) return message;
  if (Array.isArray(message))
    return message.filter(m => typeof m === "string").join(" ") || undefined;
  return undefined;
};

/**
 * Is the knowledge book on for this assistant? ally-be answers every book route 404 until the
 * assistant has the `knowledge_book` flag, so the chapters read is the answer: a result means on,
 * a 404 means off. Anything else (a network error, a server error) is "not confirmed", and the
 * caller keeps showing the knowledge screens it already had. This is the one place to switch to a
 * flag on the assistant itself if ally-be ever sends one.
 */
export const useKnowledgeBookEnabled = (
  botId: string,
): { enabled: boolean; loading: boolean; off: boolean } => {
  const query = useGetBookChaptersQuery(botId, { skip: !botId });
  const off = errorStatus(query.error) === 404;
  return { enabled: Boolean(query.data) && !off, loading: query.isLoading, off };
};

/** True while the media query matches (a phone, a reduced-motion setting). */
export const useMedia = (query: string): boolean => {
  const [matches, setMatches] = useState(() => Boolean(window.matchMedia?.(query).matches));
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return undefined;
    const on = () => setMatches(list.matches);
    on();
    list.addEventListener?.("change", on);
    return () => list.removeEventListener?.("change", on);
  }, [query]);
  return matches;
};

/** D13: on a phone the knowledge screens are for reading and searching. */
export const PHONE_QUERY = "(max-width: 767px)";

const read = (key: string): string[] => {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

const write = (key: string, ids: string[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(ids.slice(-200)));
  } catch {
    /* Private mode or blocked storage: the marker just comes back next visit. */
  }
};

/**
 * Ids the author has already seen, kept in this browser (per assistant). "New" chapters stay
 * marked until looked at; nothing about it needs to reach the server.
 */
export const useSeen = (
  scope: string,
  botId: string,
): { seen: ReadonlySet<string>; markSeen: (id: string) => void } => {
  const key = `ally-kb-seen:${scope}:${botId}`;
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set(read(key)));
  useEffect(() => setSeen(new Set(read(key))), [key]);
  const markSeen = useCallback(
    (id: string) =>
      setSeen(prev => {
        if (prev.has(id)) return prev;
        const next = new Set(prev).add(id);
        write(key, [...next]);
        return next;
      }),
    [key],
  );
  return { seen, markSeen };
};

/** True inside the book on a phone: passages say "Ask the copilot to fix this" instead of Edit. */
export const PhoneContext = createContext(false);
