import type { ChatbotDocumentRow } from "../../types/chatbots";

/** How often the new source is looked at, and for how long, before the copilot is told anyway. */
export const READ_WAIT = { everyMs: 2000, forMs: 90_000 };

/** Reading is over: it answers from it, it failed, or it waits for the owner's review. */
export const READING_OVER = new Set(["indexed", "failed", "needs_review"]);

/** The source just added, in the list the save returned: this bot's own, the newest of that title. */
export const addedSource = (
  rows: ChatbotDocumentRow[] | undefined,
  title: string,
): ChatbotDocumentRow | null =>
  (rows ?? [])
    .filter(row => row.private && !row.archived && row.title === title)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;

/**
 * Waits until a source just added has been read (or has failed, is held, or is paused with a
 * reason), so "tell me what it covers once it's read" is asked when there is something to read.
 * Gives up quietly after `forMs`: the copilot then says it is still being read.
 */
export async function waitUntilRead(
  rows: () => Promise<ChatbotDocumentRow[]>,
  documentId: string,
  { everyMs = READ_WAIT.everyMs, forMs = READ_WAIT.forMs, sleep = defaultSleep } = {},
): Promise<void> {
  for (let waited = 0; waited < forMs; waited += everyMs) {
    await sleep(everyMs);
    let row: ChatbotDocumentRow | undefined;
    try {
      row = (await rows()).find(r => r.id === documentId);
    } catch {
      continue; // one failed look is not the end of the wait
    }
    if (!row || READING_OVER.has(row.status) || row.statusMessage) return;
  }
}

const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
