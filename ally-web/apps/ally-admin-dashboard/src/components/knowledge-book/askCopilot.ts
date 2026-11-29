import type { BookChunk } from "@api";
import type { AssistantCopilotRequest } from "@types";

import { BOOK } from "./copy";

/** What the author asked about a passage: its words are wrong, or it is in the wrong chapter. */
export type PassageAsk = "fix" | "misplaced";

/** The knowledge book's wire to the copilot (P4): a passage and what is wrong with it. */
export type AskCopilot = (chunk: BookChunk, ask: PassageAsk) => void;

let seq = 0;

/**
 * The copilot message for "Ask the copilot to fix this" (phone) and "Doesn't belong here" (K4).
 *
 * The passage's own words are not put in the message: the thread is stored and shared with the
 * team, and the copilot reads knowledge only through `read_knowledge`, which masks personal
 * details (C4). So the message says what is wrong and the context carries the passage id, which
 * ally-be turns into a `<where passage=…>` line the copilot follows.
 */
export const copilotRequestFor = (chunk: BookChunk, ask: PassageAsk): AssistantCopilotRequest => {
  seq += 1;
  return {
    id: `${chunk.id}:${ask}:${Date.now()}:${seq}`,
    message: ask === "fix" ? BOOK.copilotAsk.fix : BOOK.copilotAsk.misplaced,
    context: { screen: "knowledge", passageId: chunk.id, ask },
  };
};
