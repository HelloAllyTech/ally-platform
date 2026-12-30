const STORAGE_PREFIX = "ally.book.";

/**
 * The public Handbook reader (`/book/:slug`) is retired, but a browser that used it can still hold
 * the highlights and notes it synced from someone's account (`ally.book.<slug>.v2` with a `sync`
 * field). Sign-out removes those, so the next person on a shared computer doesn't find them. Books
 * read without signing in hold no account's data and are left alone.
 */
export const clearSyncedBookData = (storage: Storage): void => {
  try {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    for (const key of keys) {
      if (!key?.startsWith(STORAGE_PREFIX)) continue;
      try {
        if (JSON.parse(storage.getItem(key) ?? "null")?.sync) storage.removeItem(key);
      } catch {
        // Not JSON, so not a synced copy.
      }
    }
  } catch {
    // Storage can be blocked by the browser; sign-out must still finish.
  }
};
