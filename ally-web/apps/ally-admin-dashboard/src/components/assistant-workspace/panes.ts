/** Good Bots phase 3: the three panes on a wide screen, left to right. The form starts hidden. */
export type WorkspacePaneId = "copilot" | "form" | "test";
export const PANE_ORDER: WorkspacePaneId[] = ["copilot", "form", "test"];

/**
 * The panes after showing or hiding one. FIX-14DEC 12 (UI5): the main column always holds the
 * Copilot or the settings. Hiding the last of the two opens the other, so the preview never sits
 * beside an empty two-thirds of the screen.
 */
export const nextPanes = (
  open: WorkspacePaneId[],
  id: WorkspacePaneId,
  show: boolean,
): WorkspacePaneId[] => {
  if (show === open.includes(id)) return open;
  let next = show
    ? PANE_ORDER.filter(p => p === id || open.includes(p))
    : open.filter(p => p !== id);
  if (!next.includes("copilot") && !next.includes("form")) {
    const other: WorkspacePaneId = id === "copilot" ? "form" : "copilot";
    next = PANE_ORDER.filter(p => p === other || next.includes(p));
  }
  return next;
};

/** Stored panes, made whole: never without the Copilot or the settings. */
export const wholePanes = (ids: WorkspacePaneId[]): WorkspacePaneId[] =>
  ids.includes("copilot") || ids.includes("form")
    ? ids
    : PANE_ORDER.filter(p => p === "copilot" || ids.includes(p));
