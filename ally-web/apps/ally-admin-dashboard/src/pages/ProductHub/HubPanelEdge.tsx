import React, { useEffect, useRef, useState } from "react";

import { shellCopy } from "./copy";
import { PANEL_WIDTH } from "./shellPrefs";

const c = shellCopy.resize;

/**
 * The open panel's right edge (board H §2): drag it to set the panel's width between 260 and
 * 480px, double-click it to go back to 300px. It is a focusable separator: ← and → change the width
 * by 20px, Home resets it. Only the outer 6px answer the pointer (1px over the panel's border, the
 * rest over the page), so it never fights the list's scrollbar. Desktop only: the phone drawer and
 * the collapsed rail have no edge.
 */
export const HubPanelEdge: React.FC<{
  width: number;
  /** `save` false while dragging: shown, saved when the drag ends. */
  onWidth: (width: number, save?: boolean) => void;
}> = ({ width, onWidth }) => {
  const drag = useRef<{ x: number; width: number; pointer: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const latest = useRef(width);
  latest.current = width;

  // No text selection anywhere while dragging, and the col-resize cursor wherever the pointer goes.
  useEffect(() => {
    if (!dragging) return undefined;
    const { userSelect, cursor } = document.body.style;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    return () => {
      document.body.style.userSelect = userSelect;
      document.body.style.cursor = cursor;
    };
  }, [dragging]);

  const end = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.pointer !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    drag.current = null;
    setDragging(false);
    onWidth(latest.current);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const next =
      e.key === "ArrowLeft"
        ? width - PANEL_WIDTH.step
        : e.key === "ArrowRight"
          ? width + PANEL_WIDTH.step
          : e.key === "Home"
            ? PANEL_WIDTH.initial
            : null;
    if (next === null) return;
    e.preventDefault();
    onWidth(next);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={c.label}
      aria-valuemin={PANEL_WIDTH.min}
      aria-valuemax={PANEL_WIDTH.max}
      aria-valuenow={width}
      tabIndex={0}
      data-testid="hub-panel-edge"
      data-dragging={dragging || undefined}
      onPointerDown={e => {
        if (e.button !== 0) return;
        // No text selection or focus jump from the press itself.
        e.preventDefault();
        e.currentTarget.focus();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { x: e.clientX, width, pointer: e.pointerId };
        setDragging(true);
      }}
      onPointerMove={e => {
        if (!drag.current || drag.current.pointer !== e.pointerId) return;
        onWidth(drag.current.width + e.clientX - drag.current.x, false);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => onWidth(PANEL_WIDTH.initial)}
      onKeyDown={onKeyDown}
      className="group absolute inset-y-0 right-[-5px] z-30 w-1.5 cursor-col-resize touch-none outline-none"
    >
      {/* The 4px blue edge, centred on the panel's border, on hover, focus and drag. */}
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-y-0 left-[-1px] w-1 bg-primary-500 group-hover:block group-focus-visible:block ${
          dragging ? "block" : "hidden"
        }`}
      />
      {!dragging && (
        <>
          <span
            aria-hidden
            className="pointer-events-none absolute left-[-11px] top-[46%] hidden size-6 items-center justify-center rounded-full border border-solid border-border-dark bg-white text-base font-semibold leading-none text-typography-900 group-hover:flex group-focus-visible:flex"
          >
            ↔
          </span>
          <span
            aria-hidden
            className="pointer-events-none absolute left-[17px] top-[calc(46%-2px)] hidden whitespace-nowrap bg-gray-700 px-2 py-1 text-xs font-normal text-white group-hover:block group-focus-visible:block"
          >
            {c.tip}
          </span>
        </>
      )}
    </div>
  );
};
