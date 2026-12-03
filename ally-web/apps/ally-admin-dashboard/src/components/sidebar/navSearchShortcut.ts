import { useEffect } from "react";

/**
 * "/" jumps to the sidebar's menu search from anywhere on the page. A page that binds "/" for its
 * own in-page search (Bug Hunter's findings, Builder Room's composer) claims the key while it is
 * mounted, so one key press does one thing. Counted, so two such pages never release each other's.
 */
let slashClaims = 0;

export const isNavSearchSlashClaimed = (): boolean => slashClaims > 0;

const claimNavSearchSlash = (): (() => void) => {
  slashClaims += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    slashClaims -= 1;
  };
};

/** Keep "/" for the calling page while it is mounted (and `enabled`). */
export const useClaimNavSearchSlash = (enabled = true): void => {
  useEffect(() => (enabled ? claimNavSearchSlash() : undefined), [enabled]);
};

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** Somewhere the person is typing: a "/" there is a slash, not a shortcut. */
export const isTextEntry = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== "function") return false;
  const field = el.closest(
    'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"], [role="searchbox"], [role="combobox"]',
  );
  if (!field) return el.isContentEditable === true;
  if (field instanceof HTMLInputElement) return !NON_TEXT_INPUT_TYPES.has(field.type);
  return true;
};
