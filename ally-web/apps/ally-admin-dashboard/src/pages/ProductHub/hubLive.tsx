import React, { useCallback, useContext, useEffect, useRef, useState } from "react";

import { setupListeners } from "@reduxjs/toolkit/query/react";
import { ReactReduxContext } from "react-redux";

import { InlineLoading } from "@ally-ui-mono/ui-shared";

import { liveCopy as c } from "./copy";

/**
 * How the Hub keeps what's on screen current (audit 12-10). Hub reads share one cache tag, so the
 * person's own writes refresh broadly, but changes made in the background (a pass finishing) or by
 * someone else (a teammate's answer) only arrive when a read asks again. Three ways it asks:
 * - when the browser tab comes back into focus (`refetchOnFocus`, Hub reads only);
 * - a slow poll while the screen waits on something or someone else (`hubWatch`);
 * - a short fast poll after something running finishes (`useSettling`), for work that follows on.
 */

/** A slow poll while waiting on someone else, or on work in the background. */
export const HUB_WATCH_MS = 45_000;
/** How long the page keeps looking after a pass finishes, for one that follows on. */
export const HUB_SETTLE_MS = 15_000;

/**
 * Refetch-on-focus and on-reconnect, only while the Hub is on screen. RTK Query needs these
 * listeners for `refetchOnFocus`; the rest of the admin never set them up, so they are scoped to
 * the Hub's mount: other pages' reads (one opts in to focus refetches already) keep behaving as
 * they do today.
 */
export const useHubListeners = () => {
  const store = useContext(ReactReduxContext)?.store;
  useEffect(() => (store ? setupListeners(store.dispatch) : undefined), [store]);
};

/**
 * Options for a Hub read that something other than this page may change: it reads again when the
 * tab comes back into focus, and every `ms` while `watching` (and the tab is in front).
 */
export const hubWatch = (watching: boolean, ms = HUB_WATCH_MS) => ({
  refetchOnFocus: true,
  refetchOnReconnect: true,
  pollingInterval: watching ? ms : 0,
  skipPollingIfUnfocused: true,
});

/**
 * True for `ms` after `working` goes from true to false: what ran may start a follow-on (the next
 * piece's interview), or finish something off (the Opportunity), a moment after it says it's done.
 */
export const useSettling = (working: boolean, ms = HUB_SETTLE_MS) => {
  const was = useRef(working);
  const [settling, setSettling] = useState(false);
  useEffect(() => {
    const finished = was.current && !working;
    was.current = working;
    if (working) {
      setSettling(false);
      return undefined;
    }
    if (!finished) return undefined;
    setSettling(true);
    const t = window.setTimeout(() => setSettling(false), ms);
    return () => window.clearTimeout(t);
  }, [working, ms]);
  return settling;
};

/**
 * A select, toggle or menu choice that saves on change: it keeps showing what was picked while the
 * save and the read after it run (instead of jumping back to the old value), then says Saved for a
 * moment. A refused save (`write` resolves false) puts the saved value back at once.
 */
export const useHeldValue = <T,>(saved: T, releaseMs = 10_000) => {
  const [held, setHeld] = useState<{ v: T } | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => {
    if (held && Object.is(held.v, saved)) {
      setHeld(null);
      setJustSaved(true);
    }
  }, [saved, held]);
  useEffect(() => {
    if (!justSaved) return undefined;
    const t = window.setTimeout(() => setJustSaved(false), 2500);
    return () => window.clearTimeout(t);
  }, [justSaved]);
  // Never hold for ever: a server that stores the value differently still lets go.
  useEffect(() => {
    if (!held) return undefined;
    const t = window.setTimeout(() => setHeld(null), releaseMs);
    return () => window.clearTimeout(t);
  }, [held, releaseMs]);
  const hold = useCallback(async (v: T, write: () => Promise<unknown>) => {
    setJustSaved(false);
    setHeld({ v });
    const ok = await write();
    if (ok === false) setHeld(null);
  }, []);
  return { value: held ? held.v : saved, saving: !!held, saved: justSaved, hold };
};

/** "Saving…", then "Saved" for a moment, beside a control that saves on change. */
export const SaveState: React.FC<{ saving: boolean; saved: boolean }> = ({ saving, saved }) =>
  saving || saved ? (
    <span role="status" className="text-xs text-typography-700">
      {saving ? c.saving : c.saved}
    </span>
  ) : null;

export const isNotFound = (error: unknown) =>
  (error as { status?: unknown } | undefined)?.status === 404;

/** The parts of an RTK Query result `HubQueryState` reads. */
export interface HubQueryLike {
  data?: unknown;
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
  refetch: () => unknown;
}

/** A quiet loading line with the spinner the Hub uses elsewhere. */
export const HubLoadingLine: React.FC<{ label?: string; className?: string }> = ({
  label = c.loading,
  className = "",
}) => (
  <div role="status" className={`flex items-center gap-2 text-[13px] ${className}`}>
    <span className="w-6 shrink-0 overflow-hidden">
      <InlineLoading />
    </span>
    <span className="text-typography-700">{label}</span>
  </div>
);

/** "Couldn't load … · Retry". */
export const HubLoadFailed: React.FC<{
  label?: string;
  onRetry: () => unknown;
  className?: string;
}> = ({ label = c.failed, onRetry, className = "" }) => (
  <p role="alert" className={`m-0 text-[13px] text-typography-900 ${className}`}>
    {label}{" "}
    <button
      type="button"
      onClick={() => void onRetry()}
      className="cursor-pointer border-0 bg-transparent p-0 text-[13px] text-primary-500 underline-offset-2 hover:underline"
    >
      {c.retry}
    </button>
  </p>
);

/**
 * One read's state, before what it shows: a loading line while it loads, "Couldn't load · Retry"
 * when it failed (a 404 shows `notFound` when given), otherwise the children, which show the data
 * or its empty line. A failed read never shows as empty, or as "you can't". Data already on screen
 * stays when a later read fails.
 */
export const HubQueryState: React.FC<{
  query: HubQueryLike;
  loading?: string;
  failed?: string;
  notFound?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ query, loading, failed, notFound, className, children }) => {
  if (query.data === undefined && query.isLoading)
    return <HubLoadingLine label={loading} className={className} />;
  if (query.data === undefined && query.isError) {
    if (notFound !== undefined && isNotFound(query.error)) return <>{notFound}</>;
    return <HubLoadFailed label={failed} onRetry={query.refetch} className={className} />;
  }
  return <>{children}</>;
};
