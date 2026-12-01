/**
 * Is the person reading signed in to Ally, and as whom?
 *
 * The consumer app keeps the login in localStorage (accessToken / refreshToken, see
 * LOCAL_STORAGE_KEYS). The reader needs only the account's id: it decides whether
 * saved chapters and notes on this browser belong to the account that is signed in
 * now. The id is the `sub` claim of the access token. Nothing is verified here — the
 * server does that on every call — and nothing from the token other than that id is
 * read or kept.
 */
import { useEffect, useState } from "react";

import { LOCAL_STORAGE_KEYS } from "@constants";

export type ReaderAccount = { userId: string };

const subOf = (jwt: string | null): string | null => {
  if (!jwt) return null;
  const part = jwt.split(".")[1];
  if (!part) return null;
  try {
    const json = atob(
      part
        .replace(/-/g, "+")
        .replace(/_/g, "/")
        .padEnd(Math.ceil(part.length / 4) * 4, "="),
    );
    const sub = (JSON.parse(json) as { sub?: unknown }).sub;
    return typeof sub === "string" && sub ? sub : null;
  } catch {
    return null;
  }
};

export const readAccount = (): ReaderAccount | null => {
  try {
    const refresh = window.localStorage.getItem(LOCAL_STORAGE_KEYS.REFRESH_TOKEN);
    const access = window.localStorage.getItem(LOCAL_STORAGE_KEYS.ACCESS_TOKEN);
    if (!refresh && !access) return null;
    const userId = subOf(access) ?? subOf(refresh);
    return userId ? { userId } : null;
  } catch {
    return null;
  }
};

/**
 * The signed-in account, kept current: re-read when another tab signs in or out
 * and when this tab regains focus (the login page is a full page load, so the
 * reader normally just starts again signed in).
 */
export const useReaderAccount = (): ReaderAccount | null => {
  const [account, setAccount] = useState<ReaderAccount | null>(readAccount);
  useEffect(() => {
    const refresh = () =>
      setAccount(prev => {
        const next = readAccount();
        return prev?.userId === next?.userId ? prev : next;
      });
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return account;
};
