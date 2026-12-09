import { useContext, useSyncExternalStore } from "react";

import { ReactReduxContext } from "react-redux";

/** "Ankita Kumar" → "AK"; one word → its first two letters. */
export const initialsOf = (name: string): string => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
};

/**
 * The signed-in person for the Hub header, from the store the admin shell fills. A page rendered
 * without a store (a test) gets nobody, drawn as "?".
 */
export const useHubSignedIn = (): { name: string; initials: string; userId: number | null } => {
  const store = useContext(ReactReduxContext)?.store;
  const user = useSyncExternalStore(
    store ? store.subscribe : () => () => undefined,
    () => store?.getState().user?.user as { id?: number; name?: string | null } | null | undefined,
    () => undefined,
  );
  const name = (user?.name ?? "").trim();
  return { name, initials: initialsOf(name), userId: user?.id ?? null };
};
