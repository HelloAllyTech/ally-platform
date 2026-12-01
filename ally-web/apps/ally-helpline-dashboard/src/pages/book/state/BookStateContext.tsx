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
  const [state, dispatch] = useReducer(bookReducer, initial.state);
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
      dispatch({ type: "replace", state: next });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [slug, storage]);

  const value = useMemo(
    () => ({ slug, state, dispatch, storageAvailable: available }),
    [slug, state, available],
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
