import { logger } from "@ally-ui-mono/ui-shared";
import { LOCAL_STORAGE_KEYS } from "@constants";

/**
 * The roleplay a learner just started, handed from the start button to the
 * simulation screen.
 *
 * It used to live in localStorage only. A large roleplay (its description,
 * reminders and checklist) written to a browser whose storage is full threw
 * QuotaExceededError right after a successful start: the learner saw "An
 * unexpected error occurred", never joined the room, and each retry ended the
 * session the last click had just created (bug v2-72, 2026-12-09).
 *
 * The in-memory copy is now the source of truth for the in-app navigation that
 * always follows a start. localStorage is only a best-effort copy so a page
 * reload mid-roleplay can still find it; failing to write it never stops a start.
 */
let current: string | null = null;

export const saveRoomData = (data: unknown): void => {
  current = JSON.stringify(data);
  try {
    localStorage.setItem(LOCAL_STORAGE_KEYS.ROOM_DATA, current);
  } catch (error) {
    // The stale copy from an earlier roleplay must not be read back on reload.
    try {
      localStorage.removeItem(LOCAL_STORAGE_KEYS.ROOM_DATA);
    } catch {
      // storage unavailable altogether: the in-memory copy is all there is
    }
    logger.error(
      `Could not save the roleplay to browser storage (${(error as Error)?.name ?? "error"}); continuing from memory`,
    );
  }
};

/** The saved roleplay as JSON text: this tab's copy first, else the one in storage. */
export const readRoomDataString = (): string | null => {
  if (current !== null) return current;
  try {
    return localStorage.getItem(LOCAL_STORAGE_KEYS.ROOM_DATA);
  } catch {
    return null;
  }
};

export const clearRoomData = (): void => {
  current = null;
  try {
    localStorage.removeItem(LOCAL_STORAGE_KEYS.ROOM_DATA);
  } catch {
    // nothing stored
  }
};
