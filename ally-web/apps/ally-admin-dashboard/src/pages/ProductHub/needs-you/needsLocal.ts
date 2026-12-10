import { useCallback, useSyncExternalStore } from "react";

/**
 * What Needs you keeps per person on this device: the list picked in the panel's combobox (kept
 * like the Roadmap's kind) and the updates marked read one by one with ✓. ally-be marks updates
 * read all at once (`POST needs-you/read`), so a single ✓ is kept here until it does more.
 */

export type NeedsKind = "all" | "questions" | "decisions" | "updates";
export const NEEDS_KINDS: NeedsKind[] = ["all", "questions", "decisions", "updates"];

const listeners = new Set<() => void>();
const notify = () => listeners.forEach(l => l());
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

const kindKey = (me: number | null) => `product-hub:needs-kind:${me ?? "anon"}`;
const readKey = (me: number | null) => `product-hub:needs-read:${me ?? "anon"}`;

const safeGet = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const safeSet = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
};

const memo = new Map<string, { raw: string | null; ids: ReadonlySet<string> }>();
const readIds = (me: number | null): ReadonlySet<string> => {
  const key = readKey(me);
  const raw = safeGet(key);
  const hit = memo.get(key);
  if (hit && hit.raw === raw) return hit.ids;
  let ids: string[] = [];
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) ids = parsed.filter((x): x is string => typeof x === "string");
  } catch {
    ids = [];
  }
  const set = new Set(ids);
  memo.set(key, { raw, ids: set });
  return set;
};

/** The updates marked read with ✓ on this device, and the way to mark one. */
export const useReadOne = (me: number | null) => {
  const ids = useSyncExternalStore(subscribe, () => readIds(me));
  const mark = useCallback(
    (id: string) => {
      // Keep the newest few hundred: old updates leave ally-be's list anyway.
      const next = [...readIds(me), id].slice(-300);
      safeSet(readKey(me), JSON.stringify(next));
      notify();
    },
    [me],
  );
  return { readIds: ids, markRead: mark };
};

const readKind = (me: number | null): NeedsKind => {
  const v = safeGet(kindKey(me));
  return NEEDS_KINDS.includes(v as NeedsKind) ? (v as NeedsKind) : "all";
};

/** The list picked in the panel's combobox, kept per person. */
export const useNeedsKind = (me: number | null): [NeedsKind, (k: NeedsKind) => void] => {
  const kind = useSyncExternalStore(subscribe, () => readKind(me));
  const set = useCallback(
    (k: NeedsKind) => {
      safeSet(kindKey(me), k);
      notify();
    },
    [me],
  );
  return [kind, set];
};
