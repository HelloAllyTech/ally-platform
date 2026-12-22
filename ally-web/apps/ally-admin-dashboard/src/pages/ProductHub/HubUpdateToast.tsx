import React, { useEffect, useRef, useState } from "react";

import { useNavigate } from "react-router-dom";

import type { HubUpdate } from "@api/productHubNeedsYou";

import { shellCopy } from "./copy";
import { quotedTitle, useMissedUpdates, updateTarget } from "./home/SinceAway";
import { Button } from "./HubButton";

const TOAST_MS = 8000;

/**
 * A toast when something moves on your ideas while you're in the Hub (board F §2): the update, View
 * to open it, × to dismiss, gone after a few seconds by itself. Updates already there when the Hub
 * opened never toast; they are in Decisions. Decisions never toast. It names the newest when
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
      <Button
        kind="ghost"
        size="sm"
        onClick={() => {
          markOne(u.id);
          setShown(null);
          navigate(updateTarget(u));
        }}
      >
        {t.view}
      </Button>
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
