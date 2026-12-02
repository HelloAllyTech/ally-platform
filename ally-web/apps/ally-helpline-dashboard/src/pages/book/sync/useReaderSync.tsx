import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useDispatch } from "react-redux";

import { handbookMeAPI } from "@api/handbookMe";

import { classify, type MeApi, runSync, syncSignature } from "./engine";
import { useBookData } from "../BookContext";
import { type ReaderAccount, useReaderAccount } from "../state/account";
import { useBookState } from "../state/BookStateContext";

export type SyncStatus =
  | "anonymous" // not signed in: everything stays on this device
  | "syncing"
  | "synced"
  | "offline" // couldn't reach the server; will try again
  | "signed-out" // the login is no longer accepted
  | "unavailable" // the book isn't live
  | "limit"; // a cap was reached; something stays on this device

export type SyncInfo = {
  status: SyncStatus;
  /** Which cap, when `status` is "limit". */
  limit?: "note" | "bookmark";
  account: ReaderAccount | null;
  syncNow: () => void;
};

const SyncContext = createContext<SyncInfo | null>(null);

export const useSyncInfo = (): SyncInfo => {
  const v = useContext(SyncContext);
  if (!v) throw new Error("useSyncInfo outside BookApp");
  return v;
};

/** Wait this long after the last change before sending (changes come in bursts). */
export const SYNC_DEBOUNCE_MS = 1500;
const RETRY_MS = [8_000, 30_000, 120_000, 300_000];

/** The RTK slice, as the engine's small interface. Calls are not tracked or cached. */
const useMeApi = (): MeApi => {
  const dispatch = useDispatch();
  return useMemo(() => {
    const e = handbookMeAPI.endpoints;
    const call = <T,>(action: unknown): Promise<T> =>
      (dispatch(action as never) as unknown as { unwrap: () => Promise<T> }).unwrap();
    const t = { track: false } as const;
    return {
      syncState: (slug, body) => call(e.syncReaderState.initiate({ slug, body }, t)),
      putBookmark: (slug, chapterId) => call(e.putBookmark.initiate({ slug, chapterId }, t)),
      deleteBookmark: (slug, chapterId) => call(e.deleteBookmark.initiate({ slug, chapterId }, t)),
      listNotes: slug => call(e.listReaderNotes.initiate({ slug }, t)),
      createNote: (slug, body) => call(e.createReaderNote.initiate({ slug, body }, t)),
      patchNote: (slug, id, body) => call(e.patchReaderNote.initiate({ slug, id, body }, t)),
      deleteNote: (slug, id) => call(e.deleteReaderNote.initiate({ slug, id }, t)),
    };
  }, [dispatch]);
};

/**
 * Keeps a signed-in reader's saved chapters, highlights, notes, progress and
 * settings in step with their account (see engine.ts for what one pass does). It
 * runs when the reader signs in and then after changes (debounced), when the
 * connection returns, and when the tab is put away. Anonymous readers: nothing runs.
 */
export const BookSyncProvider = ({ children }: { children: ReactNode }) => {
  const { slug, nav } = useBookData();
  const { state, getState, dispatch } = useBookState();
  const account = useReaderAccount();
  const api = useMeApi();

  const [status, setStatus] = useState<SyncStatus>(account ? "syncing" : "anonymous");
  const [limit, setLimit] = useState<"note" | "bookmark" | undefined>();
  const running = useRef(false);
  const again = useRef(false);
  const lastDone = useRef<string | null>(null);
  const failures = useRef(0);
  const timer = useRef<number>();
  const retryTimer = useRef<number>();
  const navRef = useRef(nav);
  navRef.current = nav;
  const stopped = useRef<"unavailable" | "signed-out" | null>(null);

  const signature = useMemo(() => syncSignature(state), [state]);
  const userId = account?.userId;

  const run = useCallback(async () => {
    if (!userId) return;
    if (stopped.current) return;
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    window.clearTimeout(retryTimer.current);
    setStatus("syncing");
    try {
      const outcome = await runSync({
        slug,
        userId,
        api,
        getState,
        dispatch,
        pathOf: id => navRef.current?.byId.get(id)?.path,
      });
      failures.current = 0;
      lastDone.current = syncSignature(getState());
      setLimit(outcome.limit);
      setStatus(outcome.limit ? "limit" : "synced");
    } catch (e) {
      const f = classify(e);
      if (f.kind === "unavailable") {
        stopped.current = "unavailable";
        setStatus("unavailable");
      } else if (f.kind === "auth") {
        stopped.current = "signed-out";
        setStatus("signed-out");
      } else {
        setStatus("offline");
        const wait = RETRY_MS[Math.min(failures.current, RETRY_MS.length - 1)];
        failures.current += 1;
        retryTimer.current = window.setTimeout(() => void run(), wait);
      }
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        // Something changed during the pass: let the signature check decide.
        if (syncSignature(getState()) !== lastDone.current)
          timer.current = window.setTimeout(() => void run(), 0);
      }
    }
  }, [api, dispatch, getState, slug, userId]);

  // Signing in (or in as someone else) starts a fresh run and forgets earlier refusals.
  useEffect(() => {
    stopped.current = null;
    lastDone.current = null;
    failures.current = 0;
    setLimit(undefined);
    setStatus(userId ? "syncing" : "anonymous");
  }, [userId]);

  // After changes: debounced, and not at all when nothing that matters changed.
  useEffect(() => {
    if (!userId || stopped.current) return undefined;
    if (signature === lastDone.current) return undefined;
    // The very first pass goes straight away; later ones wait for the burst to end.
    const delay = getState().sync?.userId === userId ? SYNC_DEBOUNCE_MS : 0;
    timer.current = window.setTimeout(() => void run(), delay);
    return () => window.clearTimeout(timer.current);
  }, [signature, userId, run, getState]);

  // Back online, or the tab is being put away: try now.
  useEffect(() => {
    if (!userId) return undefined;
    const now = () => {
      if (stopped.current) return;
      failures.current = 0;
      void run();
    };
    const hide = () => {
      if (document.visibilityState === "hidden" && syncSignature(getState()) !== lastDone.current) {
        void run();
      }
    };
    window.addEventListener("online", now);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("online", now);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [userId, run, getState]);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(retryTimer.current);
    },
    [],
  );

  const syncNow = useCallback(() => {
    stopped.current = stopped.current === "unavailable" ? "unavailable" : null;
    lastDone.current = null;
    failures.current = 0;
    void run();
  }, [run]);

  const value = useMemo<SyncInfo>(
    () => ({ status, limit, account, syncNow }),
    [status, limit, account, syncNow],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
};
