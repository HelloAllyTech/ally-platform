import { NOT_AVAILABLE_MESSAGE } from "../types";

/** Keys typed into a field aren't shortcuts. */
export const isTypingTarget = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
};

/** …nor are arrows pressed inside a control that uses arrows itself. */
export const usesOwnArrows = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  if (isTypingTarget(el)) return true;
  return !!el?.closest?.(
    '[role="radiogroup"], [role="dialog"], .book-nav, .book-table, .book-results',
  );
};

export const isNotAvailable = (error: unknown): boolean => {
  const e = error as { status?: number; data?: { message?: string } } | undefined;
  return e?.status === 404 && e.data?.message === NOT_AVAILABLE_MESSAGE;
};
