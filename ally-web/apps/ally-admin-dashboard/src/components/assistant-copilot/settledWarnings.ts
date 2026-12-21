/** What `settledWarnings` reads from each feed item. */
interface FeedTurn {
  id: string;
  role: string;
  isStreaming?: boolean;
  error?: string;
  receipt?: { warnings?: unknown[] } | null;
}

/**
 * FX17 F2 (CL-11): "Delivered with warnings" stayed in the thread for good, beside a correct next
 * question. A turn's warnings are settled once a later turn of the copilot finished cleanly (no
 * error, no warnings of its own): they go from the screen, the turn itself stays.
 */
export const settledWarnings = (messages: readonly FeedTurn[]): Set<string> => {
  const settled = new Set<string>();
  let cleanLater = false;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role !== "assistant" || m.isStreaming) continue;
    const warned = (m.receipt?.warnings?.length ?? 0) > 0;
    if (warned && cleanLater) settled.add(m.id);
    if (!m.error && !warned) cleanLater = true;
  }
  return settled;
};
