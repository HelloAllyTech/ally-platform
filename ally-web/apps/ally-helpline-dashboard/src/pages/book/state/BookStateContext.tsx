import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";

import {
  type BookAction,
  type BookLocalState,
  bookReducer,
  browserStorage,
  loadState,
  saveState,
  type StorageLike,
  storageKey,
} from "./bookLocalState";

type Ctx = {
  slug: string;
  state: BookLocalState;
  dispatch: (action: BookAction) => void;
  /**
   * The state as it is right now, including actions dispatched a moment ago that
   * have not rendered yet. For async code (the sync engine) that must not act on a
   * stale snapshot.
   */
  getState: () => BookLocalState;
  /** False when this browser won't keep anything (private mode, blocked storage). */
  storageAvailable: boolean;
};

const BookStateContext = createContext<Ctx | null>(null);

/**
 * Holds the reader's preferences and progress in memory and mirrors them to
 * localStorage. If storage is unavailable, everything still works for the visit;
 * the UI shows one calm note (PLAN §9.10). Changes made in another tab are picked
 * up through the `storage` event, so two open chapters don't overwrite each other.
 */
export const BookStateProvider = ({
  slug,
  children,
  storage = browserStorage(),
}: {
  slug: string;
  children: ReactNode;
  storage?: StorageLike | null;
}) => {
  const initial = useMemo(() => loadState(slug, storage), [slug, storage]);
  const [state, rawDispatch] = useReducer(bookReducer, initial.state);
  const latest = useRef(initial.state);
  // Settings changes are stamped here (the reducer stays pure) so that, once signed
  // in, the device that changed a setting last wins.
  const dispatch = useCallback((action: BookAction) => {
    const stamped =
      (action.type === "setPrefs" || action.type === "resetPrefs") && !action.at
        ? { ...action, at: new Date().toISOString() }
        : action;
    // Reduce here too (it is pure) so `getState()` is current before React renders.
    latest.current = bookReducer(latest.current, stamped);
    rawDispatch(stamped);
  }, []);
  const getState = useCallback(() => latest.current, []);
  const [available, setAvailable] = useState(initial.available);
  const first = useRef(true);
  const fromOtherTab = useRef(false);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (fromOtherTab.current) {
      fromOtherTab.current = false;
      return;
    }
    if (!saveState(slug, state, storage)) setAvailable(false);
  }, [slug, state, storage]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== storageKey(slug) || !e.newValue) return;
      const next = loadState(slug, storage).state;
      fromOtherTab.current = true;
      latest.current = next;
      rawDispatch({ type: "replace", state: next });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [slug, storage]);

  const value = useMemo(
    () => ({ slug, state, dispatch, getState, storageAvailable: available }),
    [slug, state, dispatch, getState, available],
  );
  return <BookStateContext.Provider value={value}>{children}</BookStateContext.Provider>;
};

export const useBookState = (): Ctx => {
  const ctx = useContext(BookStateContext);
  if (!ctx) throw new Error("useBookState must be used inside BookStateProvider");
  return ctx;
};

/** Convenience: the prefs plus a setter that merges. */
export const useBookPrefs = () => {
  const { state, dispatch } = useBookState();
  const set = useCallback(
    (prefs: Partial<BookLocalState["prefs"]>) => dispatch({ type: "setPrefs", prefs }),
    [dispatch],
  );
  return [state.prefs, set] as const;
};
