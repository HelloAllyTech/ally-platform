import React, { useCallback, useEffect, useId, useRef, useState } from "react";

import { WS } from "./copy";

/** Three panes need room: below this width they become tabs (and a phone always gets tabs). */
export const WORKSPACE_MIN_WIDTH = 1280;
/** No open pane gets less than this share of the width, in percent. */
export const PANE_MIN_SHARE = 20;
const STEP = 2;
const STEP_BIG = 10;

export interface WorkspacePane {
  id: string;
  label: string;
  content: React.ReactNode;
}

type Weights = Record<string, number>;

const readWeights = (key: string): Weights => {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(
        ([, v]) => typeof v === "number" && Number.isFinite(v) && v > 0,
      ),
    ) as Weights;
  } catch {
    return {};
  }
};

const writeWeights = (key: string, weights: Weights) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(weights));
  } catch {
    // no storage: the widths last until the page closes
  }
};

/** True while the viewport is at least `WORKSPACE_MIN_WIDTH` wide; follows resizes and zoom. */
export const useWorkspaceWide = (): boolean => {
  const query = `(min-width: ${WORKSPACE_MIN_WIDTH}px)`;
  const read = () =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(query).matches
      : false;
  const [wide, setWide] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const list = window.matchMedia(query);
    const onChange = () => setWide(list.matches);
    onChange();
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return wide;
};

/**
 * Up to three panes side by side (book plan P6, story F1), generalising `SplitBuild`.
 *
 * - From 1280px: the open panes sit side by side, with a keyboard-operable divider between each
 *   pair (arrows ±2%, Shift ±10%, Home and End). Widths are remembered under `storageKey`.
 * - Narrower (a phone, or a laptop at 200% zoom): every pane is a tab, in `tabOrder` (copilot
 *   first), one at a time. Closed panes are tabs too, so nothing becomes unreachable.
 * - One element tree in both modes and for open and closed panes (accessibility spike S1): a pane
 *   is never remounted by a resize, a zoom or being hidden, so typed text, a streaming reply and
 *   focus survive. Only the tab list, the dividers and `strip` come and go around them.
 * - Wide panes are named regions (spike S2); dividers say what they resize (S3) and show a grip
 *   at rest (S4).
 */
export const WorkspacePanes: React.FC<{
  panes: WorkspacePane[];
  /** The panes shown side by side in wide mode, as ids. */
  open: string[];
  /** Tab order below 1280px; defaults to `panes` order. */
  tabOrder?: string[];
  /** The selected tab below 1280px (controlled when given). */
  tab?: string;
  onTab?: (id: string) => void;
  storageKey: string;
  /** Group name of the layout and its tab list. */
  label: string;
  /** Shown before the panes in wide mode only (the slim form strip). */
  strip?: React.ReactNode;
  /** Starting width of a pane relative to the others (1 each), until the person drags. */
  defaultWeights?: Record<string, number>;
}> = ({ panes, open, tabOrder, tab: tabProp, onTab, storageKey, label, strip, defaultWeights }) => {
  const wide = useWorkspaceWide();
  const ids = useId();
  const root = useRef<HTMLDivElement>(null);
  const [weights, setWeights] = useState<Weights>(() => readWeights(storageKey));
  const weightsRef = useRef(weights);
  weightsRef.current = weights;

  const order = tabOrder?.length ? tabOrder : panes.map(p => p.id);
  const [tabState, setTabState] = useState(order[0]);
  const tab = tabProp ?? tabState;
  const selectTab = useCallback(
    (id: string) => {
      setTabState(id);
      onTab?.(id);
    },
    [onTab],
  );

  const shown = panes.filter(p => open.includes(p.id));
  const weightOf = (id: string) => weights[id] ?? defaultWeights?.[id] ?? 1;
  const total = shown.reduce((sum, p) => sum + weightOf(p.id), 0) || 1;
  const shareOf = (id: string) => Math.round((weightOf(id) / total) * 100);

  /** Move the boundary between `a` and its right neighbour `b` by `pct` of the whole width. */
  const shift = (a: string, b: string, pct: number, base: Weights = weightsRef.current) => {
    const w = (id: string) => base[id] ?? defaultWeights?.[id] ?? 1;
    const sum = shown.reduce((s, p) => s + w(p.id), 0) || 1;
    const pair = w(a) + w(b);
    const min = (PANE_MIN_SHARE / 100) * sum;
    const nextA = Math.min(pair - min, Math.max(min, w(a) + (pct / 100) * sum));
    return { ...base, [a]: nextA, [b]: pair - nextA };
  };

  const apply = (next: Weights) => {
    setWeights(next);
    writeWeights(storageKey, next);
  };

  const onKey = (a: string, b: string) => (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? STEP_BIG : STEP;
    let pct: number;
    switch (event.key) {
      case "ArrowLeft":
        pct = -step;
        break;
      case "ArrowRight":
        pct = step;
        break;
      case "Home":
        pct = -100;
        break;
      case "End":
        pct = 100;
        break;
      default:
        return;
    }
    event.preventDefault();
    apply(shift(a, b, pct));
  };

  const onDrag = (a: string, b: string) => (event: React.PointerEvent) => {
    event.preventDefault();
    const box = root.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const start = event.clientX;
    const base = weightsRef.current;
    const move = (e: PointerEvent) =>
      setWeights(shift(a, b, ((e.clientX - start) / box.width) * 100, base));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      writeWeights(storageKey, weightsRef.current);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onTabKey = (event: React.KeyboardEvent) => {
    const at = order.indexOf(tab);
    let next = at;
    if (event.key === "ArrowRight") next = (at + 1) % order.length;
    else if (event.key === "ArrowLeft") next = (at + order.length - 1) % order.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = order.length - 1;
    else return;
    event.preventDefault();
    selectTab(order[next]);
    document.getElementById(`${ids}-tab-${order[next]}`)?.focus();
  };

  const labelOf = (id: string) => panes.find(p => p.id === id)?.label ?? id;

  return (
    <div
      ref={root}
      className={`ally-ws__panes${wide ? "" : " ally-ws__panes--tabs"}`}
      role={wide ? "group" : undefined}
      aria-label={wide ? label : undefined}
      data-testid="workspace-panes"
      data-mode={wide ? "wide" : "tabs"}
    >
      {!wide && (
        <div role="tablist" aria-label={label} className="ally-ws__tabs">
          {order.map(id => (
            <button
              key={id}
              id={`${ids}-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls={`${ids}-pane-${id}`}
              tabIndex={tab === id ? 0 : -1}
              className="ally-ws__tab"
              onClick={() => selectTab(id)}
              onKeyDown={onTabKey}
            >
              {labelOf(id)}
            </button>
          ))}
        </div>
      )}
      <div className="ally-ws__strip" hidden={!wide || !strip}>
        {strip}
      </div>
      {panes.map(pane => {
        const visible = wide ? open.includes(pane.id) : tab === pane.id;
        const at = shown.findIndex(p => p.id === pane.id);
        const next = at >= 0 ? shown[at + 1] : undefined;
        return (
          <React.Fragment key={pane.id}>
            <div
              id={`${ids}-pane-${pane.id}`}
              className={`ally-ws__pane ally-ws__pane--${pane.id}`}
              style={wide && visible ? { flexGrow: weightOf(pane.id) } : undefined}
              hidden={!visible}
              data-testid={`workspace-pane-${pane.id}`}
              {...(wide
                ? { role: "region", "aria-label": pane.label }
                : { role: "tabpanel", "aria-labelledby": `${ids}-tab-${pane.id}` })}
            >
              {pane.content}
            </div>
            {wide && next && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label={WS.panes.divider(pane.label, next.label)}
                aria-controls={`${ids}-pane-${pane.id}`}
                aria-valuemin={PANE_MIN_SHARE}
                aria-valuemax={100 - PANE_MIN_SHARE}
                aria-valuenow={shareOf(pane.id)}
                aria-valuetext={WS.panes.share(pane.label, shareOf(pane.id))}
                tabIndex={0}
                className="ally-ws__divider"
                onPointerDown={onDrag(pane.id, next.id)}
                onKeyDown={onKey(pane.id, next.id)}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
