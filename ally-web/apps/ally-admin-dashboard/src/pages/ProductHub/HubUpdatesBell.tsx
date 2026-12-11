import React, { useEffect, useId, useRef, useState } from "react";

import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import type { HubUpdate } from "@api/productHubNeedsYou";

import { needsYouCopy, shellCopy } from "./copy";
import { quotedTitle, useMissedUpdates, updateTarget } from "./home/SinceAway";
import { hubIcon } from "./hubIcons";
import { hubPath } from "./hubRoutes";

const b = shellCopy.bell;

const age = (iso: string) => needsYouCopy.ago(iso).replace(" ago", "");

/** "Its too complex to read skills… · 1 day": the idea it is about, when the text quotes it. */
const subline = (u: HubUpdate) => [quotedTitle(u), age(u.createdAt)].filter(Boolean).join(" · ");

/**
 * The updates bell (board F §2): a dot when you missed something, and a small list of what moved
 * on your ideas, each with ✓, plus Mark all read. Decisions and questions never show here; they
 * are in Needs you. `place` says where the list opens: beside the rail, under the panel row, or
 * (`grid`, the Updates cell of the panel's nav grid, board H) under the whole grid from its left, so
 * it never runs off the left of the screen from the right-hand column.
 */
export const HubUpdatesBell: React.FC<{
  place: "rail" | "panel" | "grid";
  onNavigate?: () => void;
}> = ({ place, onNavigate }) => {
  const { missed, markOne, markAll, marking } = useMissedUpdates();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const n = missed.length;

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const go = () => {
    setOpen(false);
    onNavigate?.();
  };

  return (
    <div
      ref={wrapRef}
      className={
        place === "rail"
          ? "group relative"
          : place === "grid"
            ? "flex shrink-0"
            : "relative flex shrink-0"
      }
      data-testid={`hub-bell-${place}`}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={b.label(n)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={place === "rail" ? undefined : b.tip}
        onClick={() => setOpen(v => !v)}
        className={`relative flex cursor-pointer items-center justify-center border-0 text-typography-900 hover:bg-gray-100 ${
          place === "rail" ? "size-11" : place === "grid" ? "size-8" : "size-9"
        } ${open ? "bg-gray-100" : "bg-transparent"}`}
      >
        {hubIcon.bell}
        {n > 0 && (
          <span
            aria-hidden
            data-testid="hub-bell-dot"
            className={`absolute size-2 rounded-full border-2 border-solid border-white bg-primary-500 box-content ${
              place === "rail" ? "right-2.5 top-2" : "right-1.5 top-1"
            }`}
          />
        )}
      </button>
      {place === "rail" && !open && (
        <span
          aria-hidden
          className="pointer-events-none absolute left-[50px] top-2 z-30 hidden whitespace-nowrap bg-gray-700 px-2 py-1 text-xs text-white group-focus-within:block group-hover:block"
        >
          {b.tip}
        </span>
      )}
      {open && (
        <div
          id={id}
          role="dialog"
          aria-label={b.title(n)}
          data-testid="hub-bell-list"
          className={`absolute z-40 flex w-[340px] max-w-[calc(100vw-2rem)] flex-col border border-solid border-border-medium bg-white shadow-[0_4px_12px_rgba(0,0,0,0.18)] ${
            place === "rail"
              ? "bottom-0 left-[50px]"
              : place === "grid"
                ? "left-2 top-full"
                : "right-0 top-full mt-1"
          }`}
        >
          <div className="flex items-baseline gap-3 px-3 py-2.5">
            <strong className="flex-1 text-sm font-semibold text-typography-900">
              {b.title(n)}
            </strong>
            {n > 0 && (
              <button
                type="button"
                disabled={marking}
                onClick={() =>
                  void markAll().then(ok => {
                    if (!ok) toast.error(b.markFailed);
                  })
                }
                className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary-500 hover:underline disabled:opacity-50"
              >
                {b.markAll}
              </button>
            )}
          </div>
          <div className="max-h-[50vh] overflow-y-auto">
            {n === 0 ? (
              <p className="m-0 border-0 border-t border-solid border-border-light px-3 py-2.5 text-sm text-typography-700">
                {b.none}
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {missed.map(u => (
                  <li
                    key={u.id}
                    className="flex items-center gap-2.5 border-0 border-t border-solid border-border-light px-3 py-2"
                  >
                    <Link
                      to={updateTarget(u)}
                      onClick={() => {
                        markOne(u.id);
                        go();
                      }}
                      className="min-w-0 flex-1 break-words text-sm text-typography-900 no-underline hover:underline"
                    >
                      {u.text}
                      <span className="block text-xs text-typography-700">{subline(u)}</span>
                    </Link>
                    <button
                      type="button"
                      aria-label={b.markOne}
                      title={b.markOne}
                      onClick={() => markOne(u.id)}
                      className="size-8 shrink-0 cursor-pointer border border-solid border-border-medium bg-white text-sm font-semibold text-success-400 hover:bg-background-secondary"
                    >
                      ✓
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Link
            to={hubPath.needsYou()}
            onClick={go}
            className="border-0 border-t border-solid border-border-light px-3 py-2 text-xs text-typography-700 no-underline hover:underline"
          >
            {b.older}
          </Link>
        </div>
      )}
    </div>
  );
};

const TOAST_MS = 8000;

/**
 * A toast when something moves on your ideas while you're in the Hub (board F §2): the update, View
 * to open it, × to dismiss, gone after a few seconds by itself. Updates already there when the Hub
 * opened never toast; they wait under the bell. Decisions never toast. It names the newest when
 * several arrive at once.
 */
export const HubUpdateToast: React.FC = () => {
  const { updates, missed, markOne } = useMissedUpdates();
  const navigate = useNavigate();
  const seen = useRef<Set<string> | null>(null);
  const [shown, setShown] = useState<{ update: HubUpdate; more: number } | null>(null);

  useEffect(() => {
    if (!updates) return;
    if (!seen.current) {
      seen.current = new Set(updates.map(u => u.id));
      return;
    }
    const known = seen.current;
    const fresh = missed.filter(u => !known.has(u.id));
    updates.forEach(u => known.add(u.id));
    if (fresh.length) setShown({ update: fresh[0], more: fresh.length - 1 });
  }, [updates, missed]);

  useEffect(() => {
    if (!shown) return undefined;
    const t = window.setTimeout(() => setShown(null), TOAST_MS);
    return () => window.clearTimeout(t);
  }, [shown]);

  if (!shown) return null;
  const { update: u, more } = shown;
  const t = shellCopy.toast;
  return (
    <div
      role="status"
      data-testid="hub-update-toast"
      className="absolute right-3.5 top-[62px] z-40 flex w-[330px] max-w-[calc(100vw-1.75rem)] items-start gap-2.5 border border-l-[3px] border-solid border-border-light border-l-primary-500 bg-white px-3 py-2.5 text-sm text-typography-900 shadow-[0_2px_8px_rgba(0,0,0,0.18)]"
    >
      <span className="min-w-0 flex-1 break-words">
        <strong className="font-semibold">{u.text}</strong>
        <span className="block text-xs text-typography-700">
          {[quotedTitle(u), t.justNow, more > 0 ? t.more(more) : null].filter(Boolean).join(" · ")}
        </span>
      </span>
      <button
        type="button"
        onClick={() => {
          markOne(u.id);
          setShown(null);
          navigate(updateTarget(u));
        }}
        className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary-500 hover:underline"
      >
        {t.view}
      </button>
      <button
        type="button"
        aria-label={t.dismiss}
        onClick={() => setShown(null)}
        className="flex size-6 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-typography-700"
      >
        ×
      </button>
    </div>
  );
};
