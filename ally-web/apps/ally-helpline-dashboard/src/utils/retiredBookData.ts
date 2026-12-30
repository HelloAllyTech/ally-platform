/**
 * The public Handbook reader is gone, but a browser that used it can still hold the reader's
 * progress, highlights and notes (`ally.book.<slug>.v1` / `.v2`). Nothing reads them any more, so
 * they are deleted when the app loads. Safe to remove once those browsers have been back.
 */
export const removeRetiredBookData = (): void => {
  try {
    Object.keys(localStorage)
      .filter(key => key.startsWith("ally.book."))
      .forEach(key => localStorage.removeItem(key));
  } catch {
    // Storage can be blocked by the browser; the app must still load.
  }
};
